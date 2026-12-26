# Unlisted errors

Everything in this part answers `404` on a RunBrowser account, and is here for deployments that run with `RUNBROWSER_SURFACE=full`; see [unlisted endpoints](unlisted.md).

## Connecting a browser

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
| 409 | `session is currently attached; close the existing CDP connection first` | One CDP client per session | Close the other connection first, then retry |
| 421 | `this session is running on <host>; …` | The session exists but its browser is on a different machine, and browsers don't move | Don't retry here. Reconnect using the `connectUrl` you were given. The message names the host if you built the URL yourself |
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

To retry a CDP connection, catch the connect failure, read the status out
of the message, and reconnect on `429`/`503` only.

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
| 403 | `opening a site through a tunnel is on the Team plan and up` | `tunnel` on a session below Team |
| 400 | `invalid contextId` | Not a context id. It goes into a URL, so we check its shape rather than passing it on |
| 400 | `persistContext requires contextId` | Nothing to save it into |
| 502 | `could not create session: …` | We failed to record it. Retry |
| 502 | `could not provision browser: …` | The browser failed to start. Retry with backoff |

## Other REST shortcuts

`/pdf`, `/content`, `/scrape`, `/function`, `/export`, `/smart-scrape`,
`/map`, `/crawl` and `/download` on `connect.runbrowser.dev`. They fail as
[`/screenshot`](errors.md#screenshots) does, with these additions:

| Status | Body | Cause | What to do |
|---|---|---|---|
| 400 | `elements must be a non-empty array` | `/scrape` without `elements` | Supply them |
| 502 | `printToPDF failed: …` | `/pdf`: the browser failed mid-operation | Retry with backoff |

A `/scrape` selector that matches nothing returns an **empty result set**,
not the `400` that `/screenshot` gives.

## /v1/fetch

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

Extract is the one endpoint where two different things both return `429`,
so this is the clearest case for branching on `error` rather than status.

| Status | `error` | Cause | What to do |
|---|---|---|---|
| **402** | `spend_cap_exceeded` | **Your account has reached its monthly third-party spend ceiling.** Separate from the extract allowance: large pages cost more, so you can hit this while still inside your call allowance | Wait for the month to roll over, or contact us to raise it. `spentUsd` and `capUsd` are in the response |
| 400 | `schema_invalid` | Your JSON Schema isn't valid | Fix the schema; `message` says how |
| **422** | `schema_validation_failed` | **The model couldn't produce data matching your schema**, even after a retry | Simplify the schema, or add `instructions` telling it where to look. One more retry may succeed; two won't |
| 401 / 403 | `auth_failed` | Your key was rejected downstream | Fix the key |
| **429** | `rate_limited` | A concurrency or capacity limit downstream — **transient** | Back off and retry |
| **429** | `monthly_quota_exceeded` | Your extract allowance is gone — **not transient** | Upgrade or wait for rollover |
| 502 | `gateway_unreachable`, `gateway_error` | The browser tier failed | Retry |
| 502 | `llm_transport_failed`, `llm_provider_error`, `llm_unparseable` | The model provider failed | Retry |
| 503 | `llm_not_configured` | Extraction is temporarily unavailable | Contact us |

`422` is worth internalising: it means we reached the page and read it,
but the result didn't fit the shape you asked for. That is usually a
schema problem, not a page problem. Loosen the required fields first.

## Live viewer

Viewer URLs are signed and short-lived on purpose — anyone with the link
can watch the session.

| Status | Body | What to do |
|---|---|---|
| 401 | `a signed viewer URL is required; …` | Mint one with `POST /v1/sessions/{id}/viewer-token`. **Bearer tokens are not accepted here** |
| 401 | `viewer URL: viewer URL expired` | Mint a new one. Default life is 1 hour, max 24 |
| 403 | `viewer URL: viewer URL signature invalid` | The URL was altered, or was minted before a gateway restart. Mint a new one |
| 404 | `session not found` | The session has ended |

## A blocked page is a 200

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
no JavaScript. A check, `/screenshot` and the `browser_*` tools open the
page in real Chrome with [a coherent device profile](guide-device-profile.md).
If the wall stops a real browser too, the site has to
[allowlist our egress IP](guide-checks.md#letting-our-browsers-in): we don't
solve walls or route around them.

The MCP `fetch` tool prepends `[anti-bot block detected: …]` to the text
for the same reason — so a model doesn't summarise a block page as
content.
