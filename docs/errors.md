# Errors

Every status we return, what actually causes it, and what to do about it.

Browser automation fails constantly and mostly not because of your code —
pages hang, sites block you, capacity runs out. This page
exists so that when something breaks at 3am you can look up the exact
status you got instead of guessing.

## The one thing to know first

**Two services answer you, and their error bodies are not the same shape.**

`connect.runbrowser.dev` (`/screenshot`, MCP, and the unlisted browsers,
sessions and other REST shortcuts) answers with **plain text**.
`api.runbrowser.dev` (checks, suites, autopilot, contexts, and the unlisted
`/v1/fetch`, `/v1/search` and `/v1/extract`) answers with **JSON**.

If you write one error handler that assumes JSON everywhere, it will throw
a parse error on the exact request that was already failing, and you'll
debug the wrong thing. Branch on the host, or on the response's
content type.

```
connect.*  →  concurrency limit reached for this org
              (text/plain, with a trailing newline)

api.*      →  { "error": "target_timeout" }
              (application/json)
```

There is one exception, and it is the one you are most likely to hit:
**quota rejections from `connect.*` are JSON**, and they use different
field names from the ones `api.*` uses for the same idea.

```json
{ "error": "monthly_quota_exceeded", "used_seconds": 3600, "limit_seconds": 3600 }
```

versus, from `api.*`:

```json
{ "error": "monthly_quota_exceeded", "type": "extract", "used": 105, "limit": 100 }
```

We would rather tell you this than have you find it in production.

## JSON error shapes on api.runbrowser.dev

`error` is always present and is the thing to branch on. Everything else
is optional and you must not assume it exists.

| Shape | When | Example |
|---|---|---|
| Code only | Most execution failures. **There is no `message` key at all** | `{"error": "target_timeout"}` |
| Code + message | When there's something useful to add | `{"error": "schema_invalid", "message": "schema is not valid JSON Schema: …"}` |
| Validation | Bad request fields, one entry per field as `name: reason` | `{"error": "invalid_request", "fields": ["url: must not be blank"]}` |
| Quota | Allowance exhausted. Details are **flat**, not nested | `{"error": "monthly_quota_exceeded", "type": "fetch", "used": 5001, "limit": 5000}` |

Read `error` first. Treat `message`, `fields`, `type`, `used` and `limit`
as all potentially absent.

## What to retry, and what not to

The short version, before the exhaustive tables.

| Status | Retry? | How |
|---|---|---|
| 400, 403, 413, 415 | **No** | Your request is wrong. Retrying sends the same wrong request |
| 421 | **No** — retry elsewhere | Right session, wrong machine. Use the `connectUrl` you were given; the body names the host |
| 401 | **No** | Fix the key |
| 402 | **No** | A spend or plan ceiling. Nothing changes until the month rolls over or the ceiling is raised |
| 404 | **No** | The session is gone. Create a new one |
| 409 | Yes | Something else holds the session. Retry after closing it |
| 422 | Sometimes | The model couldn't match your schema. A retry may succeed; two won't |
| 429 | **Yes, with backoff** — unless it's a monthly quota, which won't clear until you upgrade or the month rolls over |
| 502, 504 | Yes, with backoff | Something upstream failed or was too slow |
| 503 | **Yes, after 30s** | We're full. `Retry-After: 30` is on the response |

**`Retry-After` is only ever set on the fleet-capacity 503**, always with
the value `30`. We do not send it on 429, and we do not send
`X-RateLimit-*` headers on anything. Don't build a client that depends on
headers we don't send — use exponential backoff with jitter.

## Connecting a browser

> **Unlisted.** Connecting over CDP answers `404` unless the deployment runs with `RUNBROWSER_SURFACE=full`. See [unlisted endpoints](unlisted.md).

Failures at `wss://connect.runbrowser.dev` split cleanly in two, and the
split matters more than any individual code.

**Before the WebSocket upgrade**, you get a normal HTTP response with a
status and a plain-text body. Playwright and Puppeteer surface this as
`Unexpected server response: 429`. The status is the real information.

| Status | Body | Cause | What to do |
|---|---|---|---|
| 401 | `invalid or missing token` | No key, unknown key, or one you revoked | Fix the key. Revocation normally takes effect fleet-wide in ~100–150ms; if that signal is missed it clears within 5 minutes |
| 401 | `stable session reattach requires bearer auth` | Reattaching to a stable session without auth | Send `Authorization: Bearer` or `?token=` |
| 401 | `session token invalid, expired, or already used` | One-use tokens live **60 seconds** and work once | Call `POST /v1/sessions` again and connect promptly |
| 400 | `proxies are no longer offered: remove the proxy and country parameters` | The URL still carries `proxy` or `country`. We no longer route browsers through proxies | Drop both parameters |
| 400 | `session was not created with keepAlive=true and cannot be reattached` | Only stable sessions can be reattached | Recreate with `keepAlive: true` |
| 403 | `session belongs to a different org` | That session isn't yours | Check which key you're using |
| 404 | `session not found, expired, or already destroyed` | It idled out, hit its ceiling, or was closed | Create a new one |
| 409 | `session is currently attached; close the existing CDP connection first` | One CDP client per session | Close the other connection first |
| 421 | `this session is running on <host>; …` | The session exists but its browser is on a different machine, and browsers don't move | Reconnect using the `connectUrl` you were given. The message names the host if you built the URL yourself |
| 429 | JSON `monthly_quota_exceeded` | Monthly browser-seconds are gone | Upgrade, or wait for the UTC month to roll over |
| 429 | `concurrency limit reached for this org` | You're at your tier's concurrent limit, after waiting ~20s for a slot | Close a session, back off, or upgrade |
| 503 | `the fleet is at capacity; retry shortly` | The box is genuinely full. **Not your fault and not your limit** | Retry after 30s. `Retry-After: 30` is set |
| 502 | `could not provision browser: …` | The browser failed to start | Retry with backoff |
| 502 | `upstream chrome dial failed: …` | We couldn't reach the browser we just started | Retry |

**After the upgrade**, there is no such luxury. When a session ends, the
socket closes **without a close frame** — your client reports code `1006`
(abnormal closure), or `Target closed` / `Connection closed`. There is no
reason string and no status field.

That is a real limitation and worth being explicit about: **you cannot
tell from the connection itself why a session ended.** To find out, ask:

- `GET /v1/sessions` — if it's not listed, it's gone
- Try to reattach — a `404` confirms it was destroyed

## Why did my session end?

Every termination looks identical on the wire (see above), so here is the
list of things that actually cause one.

| Reason | When | Applies to |
|---|---|---|
| **Max session duration** | After **1 hour**, or your plan's ceiling if it's lower — Free 15 min, Starter 60 min, Team 3 hours, Business 6 hours | **Every session**, whether or not it's stable |
| **Idle timeout** | **10 minutes** with nothing connected | Stable (`keepAlive`) sessions only |
| **You closed it** | `POST /v1/sessions/{id}/close`, or the dashboard | Any |
| **You disconnected** | Ordinary sessions end when your CDP connection does | Non-`keepAlive` sessions |
| **MCP session reaped** | **30 minutes** idle | Browsers owned by the MCP server |
| **We restarted the gateway** | Stable sessions survive with their remaining time intact. Ordinary sessions do not | Depends |

`GET /v1/sessions` tells you both deadlines **before** they fire, as
`expiresAt` and (for stable sessions) `idleExpiresAt`. If you have a
long-running job, read those rather than being surprised by them.

The lower of your plan's ceiling and the platform ceiling always wins.

## Sessions API

> **Unlisted.** Answers `404` unless the deployment runs with `RUNBROWSER_SURFACE=full`. See [unlisted endpoints](unlisted.md).

`POST /v1/sessions` and its subresources, on `connect.runbrowser.dev`.
Plain-text bodies.

| Status | Body | Cause |
|---|---|---|
| 405 | `method not allowed` | Wrong verb. The `Allow` header lists what's accepted |
| 401 | `invalid or missing token` | Bad key |
| 415 | `Content-Type must be application/json` | Wrong content type. Omitting the header entirely is fine |
| 413 | `request body too large (16 KB limit)` | Body over 16 KB |
| 400 | `invalid JSON: …` | Malformed body — **or an unknown field**. We reject fields we don't recognise rather than ignoring them, so a typo'd option is an error instead of a silent no-op |
| 400 | `proxies are no longer offered: remove proxy from the request` | The body still has a `proxy` object. We no longer route browsers through proxies, and we say so rather than quietly start one without it |
| 404 | `session not found` | Already gone |
| 403 | `session belongs to a different org` | Wrong key |
| 403 | `session recording is a paid feature; upgrade to Team or contact sales` | `record: true` on a Free or Starter key. Refused at create rather than silently not recording |
| 403 | `opening a site through a tunnel is on the Business plan` | `tunnel` on a session below Business |
| 400 | `invalid contextId` | Not a context id. It goes into a URL, so we check its shape rather than passing it on |
| 400 | `persistContext requires contextId` | Nothing to save it into |
| 502 | `could not create session: …` | We failed to record it. Retry |

## REST shortcuts

> **Unlisted.** All of these but `/screenshot` answer `404` unless the deployment runs with `RUNBROWSER_SURFACE=full`. See [unlisted endpoints](unlisted.md).

`/screenshot`, `/pdf`, `/content`, `/scrape`, `/function`, `/export`,
`/smart-scrape`, `/map`, `/crawl` and `/download` on
`connect.runbrowser.dev`. Plain-text bodies.

| Status | Body | Cause | What to do |
|---|---|---|---|
| 401 | `invalid or missing token` | Bad key. We check auth **before** reading your body | Fix the key |
| 400 | `proxies are no longer offered: remove the proxy and country parameters` | The query string still carries `proxy` or `country` | Drop both parameters |
| 400 | `url must be http(s)://...` | Bad scheme, **or** a URL pointing at a private/internal address, which we refuse | Use a public http(s) URL |
| 400 | `invalid json: …` | Malformed body. Limit is 1 MiB | Fix the body |
| 400 | `invalid cookies: …` | e.g. `cookies[0].name is required` | Fix the cookie |
| 400 | `format must be png\|jpeg\|webp` | `/screenshot` only | Use a supported format |
| 400 | `selector "…" matched no element` | `/screenshot`. Note `/scrape` returns an **empty result set**, not an error, for the same situation | Fix the selector |
| 400 | `elements must be a non-empty array` | `/scrape` without `elements` | Supply them |
| **504** | `page never reached document.readyState=complete: …` | **The page never finished loading.** Default 30s, max 60s | Raise `waitForTimeout` (in ms, ≤60000), or target a page that settles |
| **504** | `navigate failed: the server did not answer within …` | **The site never started to answer.** Same limit as above, and shared with it | Raise `waitForTimeout`, or retry: a server waking from sleep is often quick the second time |
| 502 | `navigate failed: the page could not be opened: …` | **There is no page at that address**: no such host, connection refused, a bad certificate, or a download. The browser's own reason is in brackets | Check the URL. Retry if the site may be restarting |
| 502 | any other `navigate failed: …`, `attach failed: …`, `printToPDF failed: …` | The browser failed mid-operation | Retry with backoff |
| 429 / 503 | as [Connecting a browser](#connecting-a-browser) | Quota, concurrency, or fleet capacity | Same handling |

**A page that answers 404 is not an error here.** You asked for a picture of it
and you get one, with a 200. The page's own status is in the
`X-Runbrowser-Page-Status` header.

## Autopilot and contexts

`/v1/agents/runs` and `/v1/contexts` on `api.runbrowser.dev`. JSON bodies in
the [standard envelope](#json-error-shapes-on-apirunbrowserdev).

| Status | `error` | Cause | What to do |
|---|---|---|---|
| 400 | `invalid_request` | Failed validation — `fields` names which. A blank `task`, more than 10 `expect` entries, an entry with no `key` | Fix the body |
| 429 | `quota_exceeded` | This month's autopilot runs are used up. The message names your plan's limit | Upgrade, or wait for the reset |
| 429 | `spend_ceiling_reached` | Your org's monthly token ceiling is spent. Separate from the run count: a small number of unusually long runs can hit this first | Wait for the reset, or talk to us about raising it |
| 503 | `llm_not_configured` | No language model configured on this deployment. Not your fault and not fixable from your side | Contact support |
| 404 | `not_found` | No such run **in your org**. A run id from another org is indistinguishable from one that never existed, which is deliberate | Check the id |

A run that starts and then fails comes back as `status: "failed"` on
`GET /v1/agents/runs/{runId}` with a `200`, not an error status. The request
to read the run succeeded; the run is what failed. Poll for `status` and do
not treat `200` as "it worked".

## /v1/fetch

> **Unlisted.** Answers `404` unless the deployment runs with `RUNBROWSER_SURFACE=full`. See [unlisted endpoints](unlisted.md).

JSON bodies. Note that most of these have **no `message` field** — the
code is the whole answer.

| Status | `error` | Cause | What to do |
|---|---|---|---|
| 403 | `invalid_url` | Blank, unparseable, or hostless | Send an absolute URL |
| 400 | `url_too_long` | Over 2048 characters | Shorten it |
| 403 | `invalid_url_scheme` | Not http or https | Use http(s) |
| 403 | `blocked_target` | The hostname or the address it resolves to is internal | Target a public address |
| 403 | `dns_unresolved` | The hostname didn't resolve | Check it; may be transient |
| 400 | `invalid_method` | Method not allowed | Use a standard method |
| 400 | `request_body_too_large` | Over 1,000,000 bytes | Shrink it |
| 400 | `headers_too_large` | Over 100 headers, or one over 8192 characters | Send fewer |
| **504** | `target_timeout` | **The site didn't respond in time.** Default 30s, max 60s | Raise `timeoutMs` (≤60000), or retry |
| 502 | `target_unreachable` | Connection refused, or the transfer failed | Check the URL; retry |
| 502 | `target_tls_error` | Their certificate is broken | Usually not fixable from your side |
| 429 | `monthly_quota_exceeded` | Fetch allowance exhausted | Upgrade or wait for month rollover |

A response over 10 MB comes back as a **success** with `truncated: true`.
It is not an error.

## /v1/search

> **Unlisted.** Answers `404` unless the deployment runs with `RUNBROWSER_SURFACE=full`. See [unlisted endpoints](unlisted.md).

| Status | `error` | Cause | What to do |
|---|---|---|---|
| 400 | `validation_failed` | Bad `includeHosts`/`excludeHosts`. Max 50 entries, 200 chars each | See `message` for which |
| **402** | `spend_cap_exceeded` | Your account has reached its monthly third-party spend ceiling | Wait for month rollover, or contact us to raise it |
| 400 | `invalid_query` | Empty `q` | Supply a query |
| **504** | `search_provider_timeout` | The search backend was too slow | Retry |
| 502 | `search_provider_unavailable` | The backend failed or returned nonsense | Retry with backoff |
| 502 | `search_provider_error` | The backend rejected the query | Retry; tell us if it persists |
| 429 | `monthly_quota_exceeded` | Search allowance exhausted | Upgrade or wait |

**Zero results is a 200 with an empty array**, not a 404 and not an error.

## /v1/extract

> **Unlisted.** Answers `404` unless the deployment runs with `RUNBROWSER_SURFACE=full`. See [unlisted endpoints](unlisted.md).

Extract is the one endpoint where two different things both return `429`,
so this is the clearest case for branching on `error` rather than status.

| Status | `error` | Cause | What to do |
|---|---|---|---|
| **402** | `spend_cap_exceeded` | **Your account has reached its monthly third-party spend ceiling.** Separate from the extract allowance: large pages cost more, so you can hit this while still inside your call allowance | Wait for the month to roll over, or contact us to raise it. `spentUsd` and `capUsd` are in the response |
| 400 | `schema_invalid` | Your JSON Schema isn't valid | Fix the schema; `message` says how |
| **422** | `schema_validation_failed` | **The model couldn't produce data matching your schema**, even after a retry | Simplify the schema, or add `instructions` telling it where to look |
| 401 / 403 | `auth_failed` | Your key was rejected downstream | Fix the key |
| **429** | `rate_limited` | A concurrency or capacity limit downstream — **transient** | Back off and retry |
| **429** | `monthly_quota_exceeded` | Your extract allowance is gone — **not transient** | Upgrade or wait for rollover |
| 502 | `gateway_unreachable`, `gateway_error` | The browser tier failed | Retry |
| 502 | `llm_transport_failed`, `llm_provider_error`, `llm_unparseable` | The model provider failed | Retry |
| 503 | `llm_not_configured` | Extraction is temporarily unavailable | Contact us |

`422` is worth internalising: it means we reached the page and read it,
but the result didn't fit the shape you asked for. That is usually a
schema problem, not a page problem. Loosen the required fields first.

## MCP server

Two layers, and they fail differently.

**HTTP layer** — plain text:

| Status | Body | What to do |
|---|---|---|
| 401 | `invalid or missing token` | Fix the key |
| **404** | `unknown or expired MCP session` | **Your session was reaped after 30 minutes idle.** Send `initialize` again — the MCP spec expects clients to handle this |
| 400 | `Mcp-Session-Id header required` | Send the ID you got from `initialize` |
| 400 | `unsupported MCP-Protocol-Version` | Use `2025-06-18` or `2025-03-26` |
| 403 | `origin not allowed` | You're calling from a browser origin we don't allow |
| 405 | `this server does not offer an SSE stream` | Use POST, not GET |

**Tool failures are not HTTP errors.** A tool that fails returns `200`
with `isError: true` and the reason as text, because that's what lets a
model read the problem and adapt instead of crashing:

```json
{ "content": [{ "type": "text", "text": "this account already has the maximum number of browsers running; close one and retry" }], "isError": true }
```

Tools time out at 120 seconds, and returned content is truncated at
120,000 characters with a marker saying so.

## Live viewer

> **Unlisted.** Minting a viewer link answers `404` unless the deployment runs with `RUNBROWSER_SURFACE=full`. See [unlisted endpoints](unlisted.md).

Viewer URLs are signed and short-lived on purpose — anyone with the link
can watch the session.

| Status | Body | What to do |
|---|---|---|
| 401 | `a signed viewer URL is required; …` | Mint one with `POST /v1/sessions/{id}/viewer-token`. **Bearer tokens are not accepted here** |
| 401 | `viewer URL: viewer URL expired` | Mint a new one. Default life is 1 hour, max 24 |
| 403 | `viewer URL: viewer URL signature invalid` | The URL was altered, or was minted before a gateway restart. Mint a new one |
| 404 | `session not found` | The session has ended |

## A check stopped at a bot wall

A wall still in the way after ten seconds fails the run, and says which wall and
which address to let in:

> step 1 (navigate https://shop.example.com): a bot wall (Cloudflare) blocked the check: allowlist our egress IP 203.0.113.7

Retrying will not get past it, and neither will rewording the task: the page
behind the wall was never seen. Allowlist the address in the wall, or in the
firewall in front of the environment, then run the check again. The same
address is under **Settings → Endpoints** and at `GET https://api.runbrowser.dev/egress`;
see [letting our browsers in](guide-checks.md#letting-our-browsers-in).

Through a [tunnel](guide-tunnel.md) the wall saw the machine running the
agent, not us, and the failure says so instead:

> a bot wall (Cloudflare) blocked the check: it opened the site through tunnel "staging", so the site has to let in the machine running it

## Tunnels

What a check, a run or the agent says when a [tunnel](guide-tunnel.md) is in
the way:

| Where | Message | Cause | What to do |
|---|---|---|---|
| A check run, `error` | `tunnel "staging" is not connected: start runbrowser-tunnel --name staging where the site can be reached` | No agent is connected under that name for your organisation. No browser was started | Start the agent, or check its log for why it stopped |
| A check step, `failed` | `the page could not be opened through tunnel "staging": this agent does not allow qa.internal:443 (it allows localhost:3000)` | The page, or something it loads, is outside the agent's `--allow` | Add it to `--allow`, if the check should open it |
| A check step, `failed` | `the page could not be opened through tunnel "staging": no such host from where the agent runs: qa.internal` | The agent's machine cannot look the name up | Run the agent where the name resolves, or fix its DNS |
| A check step, `failed` | `the page could not be opened through tunnel "staging": connection refused (…)` | Nothing listens at that address and port on the agent's side | Start the site, or check the port in the task |
| API, `400` | `invalid_tunnel` | A `tunnel` on a check, or `?tunnel=` on a run, that could not name one: 1-64 letters, digits, `.`, `-` or `_`, starting with a letter or digit | Fix the name |
| API, `403` | `not_in_plan`: `Opening a site through a tunnel is on the Business plan.` | A `tunnel` on a check or `?tunnel=` on a run, below Business | Move up to Business |
| A check run, `error` | `this check opens its site through tunnel "staging", which is on the Business plan` | The check named a tunnel before a downgrade. It pauses itself | Clear its tunnel, or move up to Business, and resume it |
| The agent, exits | `opening a site through a tunnel is on the Business plan` | The key's organisation is below Business | Move up to Business |
| The agent, exits | `the gateway did not accept the API key` | The key is wrong or was revoked. It stops rather than retrying | Use a current key |
| The agent, exits | `this account already has 50 tunnel agents connected; stop one first` | The limit is per organisation | Stop agents you no longer use |

## Blocked, not broken

> **Unlisted.** `/v1/fetch` answers `404`, and the MCP `fetch` tool is an unknown tool, unless the deployment runs with `RUNBROWSER_SURFACE=full`. See [unlisted endpoints](unlisted.md). A check that meets a wall fails and names it.

The most confusing failure in this whole product is not an error at all.

When a site blocks you, `/v1/fetch` returns **HTTP 200**. The block is
reported in the body, and `status` carries the site's real status:

```json
{
  "status": 403,
  "blocked": true,
  "blockReason": "bot_blocked",
  "blockProvider": "cloudflare",
  "body": "…"
}
```

Check `blocked` before you trust `body`. Otherwise you will happily parse
a "Checking your browser" interstitial as if it were the page, and the
bug will surface much later as bad data rather than as a failure.

`blockReason` is one of:

| Value | Meaning |
|---|---|
| `waf_challenge` | A firewall is running an interstitial challenge |
| `captcha` | A CAPTCHA wall |
| `rate_limited` | The site is rate-limiting you |
| `geo_blocked` | Refused in this region |
| `waf_block` | A firewall refused outright |
| `bot_blocked` | Identified as a bot |
| `shell_page` | A suspiciously empty page — usually a soft block |

`blockProvider` is one of `cloudflare`, `aws_waf`, `akamai`, `datadome`,
`imperva`, `perimeterx`, `kasada`, `vercel` — **and may be `null` even
when `blocked` is true**, because not every blocker identifies itself.

When you hit this, `/v1/fetch` is the wrong tool: it's plain HTTP and runs
no JavaScript. Use a real browser session, optionally with
[a coherent device profile](concepts.md#device-profile). If the wall stops a
real browser too, the site has to
[allowlist our egress IP](guide-checks.md#letting-our-browsers-in): we don't
solve walls or route around them.

The MCP `fetch` tool prepends `[anti-bot block detected: …]` to the text
for the same reason — so a model doesn't summarise a block page as
content.

## Quotas and limits

### Checks

What a plan includes for checks is in
[the checks guide](guide-checks.md#limits). Their runs and re-derivations are
counted by month, and reset at 00:00 UTC on the 1st. A run refused for the
allowance says the date it starts again.

| Code | Status | Cause | What to do |
|---|---|---|---|
| `not_in_plan` | `403` | Something the plan does not include, and the message names the plan that does: a run started with an API key on Free (what the GitHub Action and the Azure DevOps task do), a check that starts signed in on Free, a tunnel below Business | Move up a tier, or leave it out |
| `schedule_too_frequent` | `400` | An `intervalMinutes` faster than the plan runs checks: hourly on Free, 15 minutes on Starter, 5 on Team and up. The message says the fastest | Ask for that or slower |
| `check_limit_reached` | `429` | The plan's active checks are all in use | Pause or delete one, or move up a tier |

A check a downgrade left asking for something its plan no longer has (starting
signed in, a tunnel) records an `error` saying which, and pauses itself.

Inviting someone past the plan's seats is a `403` that says how many it has;
an invitation holds its seat until it is accepted, revoked or expires.

### Browser sessions

Every monthly allowance below also resets at the **UTC** month boundary. Not your
timezone, not your billing date.

| Limit | Behaviour at the limit |
|---|---|
| Concurrent sessions | Requests **wait ~20 seconds** for a free slot, then `429`. A short burst usually resolves itself |
| Monthly browser-seconds | `429 monthly_quota_exceeded` with `used_seconds`/`limit_seconds` |
| Monthly fetches, searches, extracts | `429 monthly_quota_exceeded` with `type`/`used`/`limit` |
| Fleet capacity | `503` with `Retry-After: 30` |

The difference between `429` and `503` is worth keeping straight: `429`
means *you* hit a limit, `503` means *we* did. See
[Concurrency and queueing](concepts.md#concurrency-and-queueing) for why
both exist.

## A retry policy that works

Retry the transient things, fail fast on the rest, and always cap it.

```ts tab=TypeScript
const TRANSIENT = new Set([409, 502, 503, 504]);

async function call(path: string, body: unknown, attempt = 0): Promise<any> {
  const res = await fetch(`https://api.runbrowser.dev${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.RUNBROWSER_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (res.ok) return res.json();

  const err = await res.json().catch(() => ({}));

  // A monthly quota will not clear by retrying — only an upgrade or the
  // UTC month rollover fixes it. Every other 429 is worth backing off for.
  const permanent429 = res.status === 429 && err.error === 'monthly_quota_exceeded';
  const worthRetrying = (TRANSIENT.has(res.status) || res.status === 429) && !permanent429;

  if (!worthRetrying || attempt >= 4) {
    throw new Error(`${path} failed: ${res.status} ${err.error ?? ''}`);
  }

  // Honour Retry-After when we send it (only on the 503), else back off.
  const after = Number(res.headers.get('retry-after'));
  const delay = after ? after * 1000 : 2 ** attempt * 500 + Math.random() * 250;
  await new Promise((r) => setTimeout(r, delay));
  return call(path, body, attempt + 1);
}
```

```python tab=Python
import os, random, time, requests

TRANSIENT = {409, 502, 503, 504}
API = "https://api.runbrowser.dev"


def call(path, body, attempts=5):
    headers = {"Authorization": f"Bearer {os.environ['RUNBROWSER_TOKEN']}"}
    for attempt in range(attempts):
        res = requests.post(f"{API}{path}", headers=headers, json=body)
        if res.ok:
            return res.json()

        err = res.json() if "json" in res.headers.get("content-type", "") else {}

        # A monthly quota will not clear by retrying — only an upgrade or the
        # UTC month rollover fixes it. Every other 429 is worth backing off for.
        permanent_429 = res.status_code == 429 and err.get("error") == "monthly_quota_exceeded"
        worth_retrying = (res.status_code in TRANSIENT or res.status_code == 429) and not permanent_429

        if not worth_retrying or attempt == attempts - 1:
            raise RuntimeError(f"{path} failed: {res.status_code} {err.get('error', '')}")

        # Honour Retry-After when we send it (only on the 503), else back off.
        after = res.headers.get("retry-after")
        time.sleep(int(after) if after else 2**attempt * 0.5 + random.random() * 0.25)
```

For CDP connections, the equivalent is to catch the connect failure, read
the status out of the message, and reconnect on `429`/`503` only.

## Reporting abuse

If traffic from our addresses is causing you a problem — scraping you didn't
consent to, login attempts you didn't expect, anything that looks like an
attack — mail <abuse@runbrowser.dev> with the target, the timestamps and any
log lines you have.

We can suspend a customer account, and we will where it's warranted. We would
much rather hear from you than from your hosting provider.

## Still stuck?

If you get a status that isn't on this page, or one that is but the
explanation doesn't match what you're seeing, that's a bug in our docs and
we want to know. Mail <hi@runbrowser.dev> with the status, the `error`
code, and roughly when it happened, and we'll look at the actual logs.

## Next

- [Concepts](concepts.md) — sessions, quotas, stable sessions, the viewer
- [API reference](api-reference.md) — every endpoint
- [Quickstart](quickstart.md) — your first check, suite run and CI step
