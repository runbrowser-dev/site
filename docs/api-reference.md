# API reference

Three surfaces, three hostnames:

| Host | What lives there |
|---|---|
| `api.runbrowser.dev` | [Checks](#checks) and suites, [browser contexts](#browser-contexts), [the egress IP](#egress-ip), [autopilot](#autopilot) |
| `connect.runbrowser.dev` | [Tunnels](#tunnels), [MCP](#mcp), [`POST /screenshot`](#screenshots) |
| `app.runbrowser.dev` | Dashboard, auth, keys, billing, usage |

Auth everywhere is your API key, as `Authorization: Bearer ab_…`. The
machine-readable spec for the `/v1` API is served at
`GET https://api.runbrowser.dev/v1/openapi.yml`.

Everything up to [errors](#errors) is what a RunBrowser account can call. After
that, under **Unlisted**, is what the browser platform under the checks offers
besides them: CDP, sessions, the other REST shortcuts and the `/v1` primitives.
They answer `404` on a RunBrowser account. See
[unlisted endpoints](unlisted.md).

---

## Checks

A journey worked out once and repeated on a schedule. Concepts, the heal rules
and how to write a good task are in the [checks guide](guide-checks.md).

### `POST /v1/checks`

```json
{
  "name": "Checkout still reaches payment",
  "task": "Go to shop.example.com, add the first product to the basket, go to checkout, and confirm the page shows a total and a card payment option.",
  "intervalMinutes": 60,
  "contextId": null,
  "savesContext": false,
  "tunnel": null
}
```

```json
{
  "checkId": "…", "name": "Checkout still reaches payment",
  "task": "…", "intervalMinutes": 60, "enabled": true, "learned": false,
  "lastStatus": null, "lastRunAt": null, "nextRunAt": "2026-08-23T12:00:00Z",
  "consecutiveFailures": 0, "createdAt": "2026-08-23T12:00:00Z",
  "suiteId": null, "contextId": null, "savesContext": false, "tunnel": null
}
```

`learned` is false until the first run has worked the steps out. A check that
has not learned has never been able to fail. `suiteId` is the suite it belongs
to, or `null`.

`intervalMinutes` defaults to 60. How low it can go depends on the plan: 60 on
Free, 15 on Starter, 5 on Team and Business. Faster than the plan allows is
`400` `schedule_too_frequent`, and the message says what the plan allows. Under
5 is an `invalid_request` on every plan, because below that a run has not
finished before the next is due.

`contextId` names a [browser context](#browser-contexts), and every browser the
check opens starts with its cookies. With `savesContext: true` it is instead
the check that signs in: it starts signed out, and when a run passes, the
cookies it ended with replace the context's. One check saves into each context.
How the two fit together is in [logging in](guide-checks.md#logging-in).
Checks that start signed in are on Starter and up: on Free, `contextId` or
`savesContext` is `403` `not_in_plan`. `savesContext` without `contextId` is
`400` `context_required`, a `contextId` that is not an id is `400`
`invalid_context`, a context that is not this org's is `404`, and a second
check saving into the same context is `409` `context_has_a_saver`, which names
the check that already does.

A check that saves a sign-in another active check starts from is not counted
towards the plan's check limit, and one that paused itself is, since it comes
back on its own. The limit is 25 on Free and 250 on Starter; Team and Business
have none. Past it, creating a check is `429` `check_limit_reached`.

`tunnel` names a [tunnel](#tunnels), and every page the check opens goes
through it: for a site only your network reaches. Tunnels are on the Business
plan; below it, `tunnel` is `403` `not_in_plan`. A name that could not name one
is `400` `invalid_tunnel`; a tunnel that is not connected when the check runs
makes that run an `error` saying so.

`GET /v1/checks` lists them. `GET /v1/checks/{checkId}` reads one.
`PATCH /v1/checks/{checkId}` takes `name`, `intervalMinutes`, `enabled`,
`contextId` (`""` to start signed out), `savesContext` and `tunnel` (`""` for
none; the steps stay), and refuses them the same way as create. Re-enabling
clears the failure count. Changing where it starts forgets the steps, and the
next run works them out again. A check you disable stays out of suite
runs. One that paused itself after repeated failures also reads
`"enabled": false`, but [stays in and fails](guide-checks.md#a-check-that-paused-itself-still-counts)
until a run passes. A change that would take the org past its check limit, such
as switching a check back on, is `429` `check_limit_reached` and applies none
of it. `DELETE /v1/checks/{checkId}` removes it.

### `POST /v1/checks/{checkId}/run`

Runs it now rather than waiting for the schedule, and returns the result, in
the shape of one entry of [its runs](#get-v1checkscheckidruns).
Synchronous, unlike an autopilot run: a replay is seconds, and "is it working
right now" is worthless as a promise to answer later. `?tunnel=name` opens its
pages through that [tunnel](#tunnels) for this run instead of the check's own.

A run started with an API key, which is what the GitHub Action and the Azure
DevOps task do, is on Starter and up. On Free this is `403` `not_in_plan`, and
checks run on their schedule and from the portal. `?tunnel=` below Business is
`403` `not_in_plan` too.

### `GET /v1/checks/{checkId}/runs`

The latest 50 runs, newest first.

```json
[
  {
    "runId": "…", "checkId": "…", "status": "failed",
    "detail": "1 assertion(s) no longer hold: page no longer contains \"€98.44\"",
    "results": "[{\"key\":\"total\",\"held\":false,\"expected\":\"€98.44\",\"detail\":\"…\"}]",
    "learnings": 0, "startedAt": "2026-08-23T12:00:00Z", "durationMs": 8400
  }
]
```

`status` is one of:

| Status | Meaning |
|---|---|
| `passed` | Every step ran and every assertion held |
| `failed` | Every step ran and an assertion no longer holds; or the site [answered with an error, or not at all](guide-checks.md#an-error-page-is-a-failure); or it [no longer took the saved sign-in](guide-checks.md#when-the-sign-in-has-expired), and `detail` starts `signed out:`; or the page changed and somebody said that was a bug. **This is a finding** |
| `drifted` | A step could not be carried out and the journey could not be re-derived |
| `healed` | A step could not be carried out and another way through was found. **Not a pass** on its own: it waits for a person to say whether the change was meant. How a suite run counts it depends on the plan; see [running a suite](#post-v1suitessuiteidrun) |
| `error` | Something on our side; the browser context it starts from is empty or was deleted; the tunnel it names is not connected; the allowance is spent; or the plan no longer allows what the check asks for, after a move to a lower plan: starting signed in on Free, or a tunnel below Business. The last two also pause the check |

`healId` and `reviewUrl` are set when a run was about a change like that. Open
`reviewUrl` signed in to answer
["real bug, or fine?"](guide-checks.md#real-bug-or-fine); there is no endpoint
for answering with an API key.

`learnings` is how many [AI learnings](guide-checks.md#limits) the run used. It
is zero for the overwhelming majority, because a replay uses no model.

### `GET /v1/suites`

This org's suites, oldest first. Suites are made, and checks moved into them,
in the dashboard under **Checks**. This is where a pipeline gets the
`suiteId` from.

```json
[
  {
    "suiteId": "…", "name": "Checkout", "intervalMinutes": 15, "checkCount": 7,
    "lastRun": { "suiteRunId": "…", "passed": 6, "failed": 1, "total": 7, "passRate": 86,
                 "startedAt": "2026-08-23T12:00:00Z", "durationMs": 41000 },
    "createdAt": "2026-08-20T09:00:00Z"
  }
]
```

`checkCount` is what a run would execute: every check in it except those a
person paused.

### `POST /v1/suites/{suiteId}/run`

Runs every check in the suite now and returns the result. This is the call a
deploy pipeline makes. It is synchronous, and every check runs even after one
fails; [suites](guide-checks.md#suites-and-running-them-after-a-deploy) says
why. Checks with `savesContext` run first and the rest wait for them, so what
starts signed in starts from a sign-in made for this run.

```json
{
  "run": { "suiteRunId": "…", "passed": 6, "failed": 1, "total": 7, "passRate": 86,
           "startedAt": "2026-08-23T12:00:00Z", "durationMs": 41000 },
  "cases": [
    { "runId": "…", "checkId": "…", "name": "Checkout reaches the payment step",
      "status": "failed", "detail": "…", "results": "[…]", "durationMs": 9100,
      "healId": null, "reviewUrl": null }
  ],
  "fixesNeedApproval": true
}
```

`POST /v1/suites/run?name=Smoke` is the same run, for the suite with that name;
upper and lower case are the same. When two suites share the name it answers
`409 ambiguous_suite` and runs neither.

`?tunnel=name` runs every check of this run through that [tunnel](#tunnels),
whatever each names itself, and only for this run: how a CI job checks the app
it just started. See [from a CI job](guide-tunnel.md#from-a-ci-job).

`failed` counts everything that did not pass, including drift and errors; each
case says which. A `healed` case depends on the plan. On Team and Business
only `passed` counts as passed, so a `healed` case nobody has approved fails
the run until a person approves the change at its `reviewUrl`. On Free and
Starter a `healed` case counts as passed, and its `reviewUrl` still asks the
question. `fixesNeedApproval` says which rule this run used: `true` on Team and
Business, `false` below.

The answer is `200` when the run worked, whatever it found, so read
`run.failed`. A run started with an API key is on Starter and up, so on Free
this is `403` `not_in_plan`, as is `?tunnel=` below Business. `400`
`empty_suite` means the suite has nothing to run, and `404` that there is no
such suite in this org.

`GET /v1/checks/usage` shows this month's runs and AI learnings against the
plan; see [going over](guide-checks.md#going-over).

## Browser contexts

A saved cookie jar, so a run does not have to log in again every time. A
container is destroyed on release and Chromium's profile goes with it, so
without one every browser starts signed out of everything. A check names one
with `contextId`, and one check fills it by signing in, with `savesContext`;
see [logging in](guide-checks.md#logging-in). Checks that start signed in are
on Starter and up.

**Cookies only.** Not `localStorage`, not `sessionStorage`, not IndexedDB.
That is a real limit, not an omission: `localStorage` can only be written
while the page is already on the origin that owns it, and a browser that has
just started is not on any origin — restoring it would mean visiting every
origin first, which is a visit you did not ask for and one the site can see. If
your target keeps its session token in `localStorage` rather than a cookie,
this will not restore it.

### `POST /v1/contexts`

```json
{ "name": "staging-admin" }
```

```json
{ "contextId": "…", "name": "staging-admin", "hasState": false,
  "updatedAt": null, "createdAt": "2026-08-23T12:00:00Z" }
```

`name` is optional and is for whoever later has to tell these apart; the id is
the identity. `hasState` is how you know whether anything has been written
into it yet. The cookies themselves are never returned — they are credentials
for someone else's site, and only the browser has any use for them.

`GET /v1/contexts` lists this org's contexts, newest first.
`DELETE /v1/contexts/{contextId}` removes one, and is `204` whether or not it
was there: deleting the same thing twice gets you what you wanted both times.

## Egress IP

### `GET /egress`

Every page a check opens on the internet is requested from one fixed IPv4
address, the same for every check and every customer. This returns it. No key
needed, so a pipeline that writes firewall rules can fetch it.

```bash
curl https://api.runbrowser.dev/egress
```

```json
{"ip":"203.0.113.7"}
```

Allowlist it where a bot wall or a firewall stops a check; see
[letting our browsers in](guide-checks.md#letting-our-browsers-in). A page
opened through a [tunnel](#tunnels) comes from where the tunnel's agent runs
instead.

---

## Tunnels

On `connect.runbrowser.dev`. An agent you run inside your network holds a
connection here, and checks that name it open their pages through it. How to
run one is in the [tunnel guide](guide-tunnel.md).

### `GET /tunnel/agent/{platform}`

The agent itself, for `linux-amd64`, `linux-arm64`, `darwin-amd64`,
`darwin-arm64` or `windows-amd64`. No key needed.

### `GET /v1/tunnels`

Your organisation's connected tunnels.

```json
[
  { "name": "staging", "agents": 1, "connectedAt": "2026-12-21T08:00:00Z",
    "allow": ["qa.internal", "localhost:3000"], "from": "198.51.100.4" }
]
```

`agents` counts the agents connected under that name; the newest is used, and
`allow` and `from` are its. An empty `allow` means it opens anything its
machine reaches.

### `GET /v1/tunnel`

The agent's own connection, a websocket. Not for calling by hand.

---

## Autopilot

Describe a task in plain language and a browser works through it. Concepts,
limits and what it is bad at are in the [autopilot guide](guide-autopilot.md);
this is the wire format.

### `POST /v1/agents/runs`

```json
{
  "task": "Go to news.ycombinator.com and give me the title of the top story.",
  "expect": [
    { "key": "top_story_title", "what": "headline of the number one story" },
    { "key": "site_name", "what": "the site's own name", "equals": "Hacker News" }
  ]
}
```

Returns `202` with a run id, immediately:

```json
{ "runId": "…", "status": "running" }
```

`202` rather than `200` because the work has been accepted and has not been
done. Poll the run to get the answer. Submit-and-poll rather than a held-open
request: a run takes minutes, and a request held open for minutes dies to the
first proxy timeout between you and us. Every check that could refuse the run
— your plan's run allowance, the spend ceiling — has already happened by the
time you get an id, so an id means the work is genuinely under way.

`expect` is optional. Supply it and the run collects exactly those and nothing
else; leave it out and it works out for itself what the task requires. An
entry with `equals` is an assertion and gets a verdict; one without is a
question and gets a value.

### `GET /v1/agents/runs/{runId}`

```json
{
  "runId": "…",
  "status": "complete",
  "task": "Go to news.ycombinator.com …",
  "result": "The top story is …",
  "facts": "{\"top_story_title\":\"…\",\"site_name\":\"Hacker News\"}",
  "evidence": "{\"site_name\":{\"url\":\"https://news.ycombinator.com/\",\"quote\":\"Hacker News\",\"seenAt\":\"…\"}}",
  "verdicts": "{\"site_name\":\"passed\"}",
  "steps": 2,
  "startedAt": "2026-08-23T12:00:00Z",
  "durationMs": 9800
}
```

`status` is `running`, `complete`, `failed`, `exhausted` or `abandoned`.
`exhausted` means the run used up its actions with the goal unmet; it is not
`complete`. `abandoned` means it started and never finished, because the
process running it died or was restarted. `facts`, `evidence` and
`verdicts` are JSON documents carried as strings — their keys are yours,
whatever you passed in `expect` or whatever the run derived, so they have no
fixed schema.

**A fact missing from `evidence` was not read off a page.** Treat it as the
model talking rather than the web answering.

Verdicts are `passed`, `failed` or `unresolved`. `unresolved` means no value
was found at all, which is a different problem from finding the wrong one —
do not collapse the two.

---

## MCP

`POST https://connect.runbrowser.dev/mcp` — Model Context Protocol over
Streamable HTTP. Twelve `browser_*` tools. `?tunnel=name` opens every page of
the connection through that [tunnel](#tunnels). `fetch`, `search` and `extract` are
[unlisted](unlisted.md). See [mcp.md](mcp.md).

---

## Screenshots

`POST /screenshot` on `connect.runbrowser.dev` is the one REST shortcut a
RunBrowser account can call: a one-shot HTTP endpoint for when you want a
picture of a page rather than a browser. It provisions a browser, does the
work, and releases it. The other shortcuts are [unlisted](#rest-shortcuts).

It takes **either** a `url` to load **or** `html` to render directly — one or
the other, not both. `html` is for a page you generated yourself.

```json
{
  "url": "https://example.com",
  "waitForTimeout": 5000,
  "cookies": [{ "name": "session", "value": "…" }],
  "headers": { "X-Custom": "value" }
}
```

`cookies` defaults its URL scope to the page you're loading, so
`{name, value}` alone works for the common case — that's what gets you
past consent walls and age gates in a single call.

**Check `X-Runbrowser-Page-Status` before you trust the result.** Our own status
says whether the work was done, and a screenshot of somebody's 404 page is work
done. This response header carries what the page itself came with, after
redirects. It is absent when you sent `html`.

### `POST /screenshot` → `image/png|jpeg|webp`

Capture the rendered page — or one element of it — as an image. The response
body is the image bytes with the matching `Content-Type`; there is no JSON
envelope to unwrap.

**Options**

| Field | Type | Default | Notes |
|---|---|---|---|
| `format` | `png` \| `jpeg` \| `webp` | `png` | `Content-Type` follows this |
| `fullPage` | boolean | `false` | The whole scrollable page, not just the viewport. Scrolled through first, so pictures that wait to be seen are in it |
| `selector` | string | — | Clip to the first match, even below the fold. Takes precedence over `fullPage` |
| `quality` | 1–100 | 80 | `jpeg` and `webp` only; ignored for `png` |
| `viewport` | `{width,height}` | 1280×720 | The emulated screen size |

**Request**

```bash
curl -X POST https://connect.runbrowser.dev/screenshot \
  -H "Authorization: Bearer $RUNBROWSER_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{ "url": "https://example.com", "options": { "fullPage": true } }' \
  --output page.png
```

A `selector` that matches nothing returns `400` rather than quietly handing
back the whole page.

---

## Errors

Full reference, including every code and what to do about it:
**[Errors](errors.md)**.

The essentials. `api.runbrowser.dev` returns a JSON envelope in which
`error` is always present and everything else is optional. A body that fails
validation names the fields:

```json
{ "error": "invalid_request", "fields": ["task: must not be blank"] }
```

A refusal says why, in words you can act on:

```json
{ "error": "schedule_too_frequent",
  "message": "The Free plan runs a check at most every hour. Ask for 60 minutes or more, or move up a tier." }
```

`connect.runbrowser.dev` returns **plain text** instead — with one
exception, quota rejections, which are JSON. A handler that assumes JSON
from both will fail to parse the error it was trying to report. See
[the shapes](errors.md#the-one-thing-to-know-first).

| Status | Means |
|---|---|
| 400 | The request is wrong; `fields` or `message` says how |
| 401 | Missing, malformed, or revoked key |
| 402 | `spend_cap_exceeded`: the monthly spend ceiling is reached. Nothing changes until the month rolls over or the ceiling is raised |
| 403 | `not_in_plan`: your plan doesn't include this, and the message names the plan that does |
| 429 | Concurrency limit (after waiting for a slot), monthly quota, or the plan's check limit (`check_limit_reached`) |
| 502 | The browser or an upstream failed |
| 503 | The fleet is full — retry after 30s (`Retry-After` is set) |
| 504 | The page or the target never finished loading |

Revoking a key propagates across the fleet in about 100–150ms rather than
waiting out a cache TTL.

---

## Unlisted (RUNBROWSER_SURFACE=full)

A RunBrowser account gets `404` from every endpoint in this section; see
[unlisted endpoints](unlisted.md). These are what the browser platform under
the checks offers besides them, and they answer only on a deployment that runs
with `RUNBROWSER_SURFACE=full`.

### Connecting a browser

> **Unlisted.** Answers `404` unless the deployment runs with `RUNBROWSER_SURFACE=full`. See [unlisted endpoints](unlisted.md).

```
wss://connect.runbrowser.dev?token=ab_…
```

Works with `chromium.connectOverCDP()` and `puppeteer.connect({browserWSEndpoint})`.

| Query param | |
|---|---|
| `token` | your API key |
| `session` | reattach to a stable session (`ssn_…`) or redeem a one-use token (`tk_…`) |

Proxies are no longer offered. A URL that still carries `proxy` or `country`
gets a `400` saying so, rather than a browser quietly started without one.

### Sessions

> **Unlisted.** Answers `404` unless the deployment runs with `RUNBROWSER_SURFACE=full`. See [unlisted endpoints](unlisted.md).

### `POST /v1/sessions`

Create a session up front instead of connecting directly. Two reasons to
bother: it keeps your API key out of the connect URL, and it's how you get
a stable session.

```json
{
  "keepAlive": true,
  "maxIdleSeconds": 600,
  "record": true,
  "contextId": "…",
  "persistContext": false
}
```

`contextId` starts the browser from a saved cookie jar, so the session begins
signed in — see [browser contexts in a session](#browser-contexts-in-a-session).

`record: true` captures the whole session for replay (Team and up — a
Free or Starter key gets `403`). Also works as `?record=true` on a direct
connect URL. Retrieve it after the session ends with
[`GET /v1/sessions/{id}/recording`](#get-v1sessionsidrecording).

```json
{
  "sessionId": "ssn_…",
  "connectUrl": "wss://connect.runbrowser.dev/connect?session=ssn_…",
  "expiresAt": "2026-08-12T12:00:00Z",
  "maxIdleSeconds": 600,
  "maxDurationSeconds": 3600
}
```

Without `keepAlive`, you get a short-lived one-use `tk_…` token instead —
the credential-safe connect flow, with no parked browser and no idle
billing.

### `GET /v1/sessions`

Every session your org currently has running, newest first. Use it to find
sessions you've lost track of — a parked stable session keeps billing until
it idles out, so this is how you see what you're paying for.

```json
{
  "count": 1,
  "sessions": [
    {
      "sessionId": "ssn_…",
      "startedAt": "2026-08-12T22:03:04Z",
      "keepAlive": true,
      "parked": true,
      "parkedAt": "2026-08-12T22:03:04Z",
      "idleExpiresAt": "2026-08-12T22:08:04Z",
      "expiresAt": "2026-08-12T22:18:04Z"
    }
  ]
}
```

`parked` means no client is attached right now. `idleExpiresAt` is when the
session releases itself if nobody reconnects; `expiresAt` is the absolute
ceiling. Whichever comes first wins. Both are absent for a one-shot session.

### `GET /v1/sessions/{id}/recording`

The replay for a recorded session, once it has ended. `404` if the session
was not recorded or the recording has aged out of retention.

```json
{
  "sessionId": "ssn_…",
  "url": "https://…/recordings/2026-08-17/ssn_….ndjson.gz",
  "startedAt": "2026-08-17T10:00:00Z",
  "durationMs": 42000,
  "frameCount": 84,
  "sizeBytes": 1048576,
  "truncated": false,
  "format": "runbrowser-frames-v1"
}
```

`url` is a gzipped newline-delimited log — each line `{ "t": msSinceStart,
"d": "<base64 JPEG>" }`. Play it in the browser at `/replay?url=<url>`, or
decode it yourself: the format is stable and named by `format`. `truncated`
is `true` when a very long session hit the capture size cap and recording
stopped before the session did.

### `POST /v1/sessions/{id}/close`

Force-release. Stops the meter. Call it when you're done with a stable
session.

### `POST /v1/sessions/{id}/viewer-token`

```json
{ "ttlSeconds": 3600 }
```

```json
{
  "sessionId": "ssn_…",
  "viewerUrl": "wss://connect.runbrowser.dev/view/active?session=…&exp=…&sig=…",
  "webUrl":    "https://connect.runbrowser.dev/viewer?session=…&exp=…&sig=…",
  "expiresAt": "2026-08-12T13:00:00Z"
}
```

Default TTL 1 hour, max 24. HMAC-signed; no API key in the URL.

### Browser contexts in a session

> **Unlisted.** Sessions answer `404` unless the deployment runs with `RUNBROWSER_SURFACE=full`. With checks, use `contextId` and `savesContext` on [`POST /v1/checks`](#post-v1checks) instead.

Pass a [browser context](#browser-contexts) at session create:

```json
{ "keepAlive": true, "contextId": "…", "persistContext": true }
```

`contextId` loads the jar into the browser **before anything navigates**, so
your first request is already authenticated rather than landing on a login
page. `persistContext` writes the jar back when the session ends.

They are separate switches on purpose. The shape that matters — sign in once,
then run a hundred cases from that state — wants to load every time and save
never. If every run wrote back, the hundredth run's leftovers become the next
suite's starting state, and you have a test suite whose result depends on the
order it happened to run in. So: one job with `persistContext` that does the
login, and everything else with `contextId` alone.

Contexts also go stale. You are restoring the client half of a session; the
server can still have expired it. When runs start failing at the login wall,
re-run the job that saves. One writer per context — two sessions both
persisting to the same one will clobber each other.

### REST shortcuts

> **Unlisted.** All of these but [`/screenshot`](#screenshots) answer `404` unless the deployment runs with `RUNBROWSER_SURFACE=full`. See [unlisted endpoints](unlisted.md).

One-shot HTTP endpoints on `connect.runbrowser.dev`, for when you want a
result rather than a browser. Each one provisions a browser, does the work,
and releases it. The body shapes follow the conventions common to this class
of service, so a script written against another one usually needs only a
change of host.

`/pdf`, `/content` and `/scrape` take the same body as
[`/screenshot`](#screenshots): **either** a `url` to load **or** `html` to
render directly, plus `waitForTimeout`, `cookies` and `headers`. `html` is what
you want for documents you generated yourself: an invoice, a report, an OG
image. Publishing a customer's billing details to a public URL just to turn
them into a PDF is not a step anyone should have to take.

```json
{ "html": "<h1>Invoice INV-2026-0001</h1>…", "options": { "printBackground": true } }
```

Check `X-Runbrowser-Page-Status` on these too, [as on `/screenshot`](#screenshots).

### `POST /pdf` → `application/pdf`

> **Unlisted.** Answers `404` unless the deployment runs with `RUNBROWSER_SURFACE=full`. See [unlisted endpoints](unlisted.md).

Render the page to a PDF. The response body is the PDF bytes.

**Options**

| Field | Type | Default | Notes |
|---|---|---|---|
| `format` | `A4` \| `Letter` \| … | `Letter` | Paper size |
| `landscape` | boolean | `false` | |
| `printBackground` | boolean | `false` | **See the warning below** |
| `marginTop` / `marginBottom` / `marginLeft` / `marginRight` | CSS length | `0` | e.g. `"0.4in"` |

**Request**

```bash
curl -X POST https://connect.runbrowser.dev/pdf \
  -H "Authorization: Bearer $RUNBROWSER_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{ "html": "<h1>Invoice INV-2026-0001</h1>", "options": { "printBackground": true } }' \
  --output invoice.pdf
```

**Set `printBackground` unless you mean not to.** It defaults to `false`,
matching Chrome, which means every background colour in your document is
dropped: header blocks, table shading, status badges. You get a valid PDF
with no error and no warning — and white text on a coloured block becomes
white text on white. It is the most common way a generated document is
silently wrong.

### `POST /content` → `text/html`

> **Unlisted.** Answers `404` unless the deployment runs with `RUNBROWSER_SURFACE=full`. See [unlisted endpoints](unlisted.md).

The page's HTML **after JavaScript has run** — `document.documentElement.outerHTML`,
not the raw server response. Use it when you want the fully-hydrated DOM to
parse yourself; use [`/v1/fetch`](#post-v1fetch) instead if you want it
cleaned into markdown or text.

**Request**

```bash
curl -X POST https://connect.runbrowser.dev/content \
  -H "Authorization: Bearer $RUNBROWSER_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{ "url": "https://example.com", "waitForTimeout": 3000 }'
```

The response is the raw HTML string with `Content-Type: text/html`.

### `POST /scrape` → JSON

> **Unlisted.** Answers `404` unless the deployment runs with `RUNBROWSER_SURFACE=full`. See [unlisted endpoints](unlisted.md).

Pull specific values out of the page by CSS selector, in one call, without
shipping your own extraction code.

**Request**

```json
{ "url": "https://example.com", "elements": [
  { "selector": "h1" },
  { "selector": "a", "result": "attr", "attribute": "href" }
] }
```

`result` is `text` (default, `innerText`), `html` (`innerHTML`), or `attr`
(the named `attribute`).

**Response** — one entry per selector, each with every match:

```json
{
  "data": [
    { "selector": "h1", "results": ["Example Domain"] },
    { "selector": "a", "results": ["https://www.iana.org/domains/example"] }
  ]
}
```

A selector that matches nothing returns an **empty** `results` array, not an
error — a missing element is a normal result when you're scraping.

### `POST /function` → JSON

> **Unlisted.** Answers `404` unless the deployment runs with `RUNBROWSER_SURFACE=full`. See [unlisted endpoints](unlisted.md).

Run your own JavaScript against the rendered page, in one call.

```json
{ "url": "…", "code": "return { title: document.title, n: args.n * 2 }", "args": { "n": 21 } }
```

`code` is the body of an async function receiving `args`. `await` freely and
`return` a JSON-serialisable value.

The code runs **in the page**, not in a server-side Puppeteer — there is no
`page` object and no filesystem, but there is the DOM, `fetch`, and the page's
own session. It grants nothing you couldn't already do over CDP; it removes
having to open and close a session to do it.

Two failures are reported as `400` rather than disguised. If your code throws
you get its message and stack back, because a stack from your own code is what
makes it debuggable. And if you return something that cannot be JSON — a DOM
node, a function — you get told so, rather than a `200` containing `{}`. Return
`el.textContent`, not `el`.

### `POST /export` → the resource, as-is

> **Unlisted.** Answers `404` unless the deployment runs with `RUNBROWSER_SURFACE=full`. See [unlisted endpoints](unlisted.md).

Pull a non-HTML resource out through the browser's session: a PDF behind a
login, an image, a CSV an application only serves to an authenticated user.

```json
{ "url": "https://example.com/private/invoice.pdf", "cookies": [ … ] }
```

The response is the file itself with its own content type — not JSON, not
base64. The upstream status is passed through, so a `404` arrives as a `404`.

It navigates to the URL's **origin** and fetches the target from inside that
page. Navigating straight at a PDF hands it to Chrome's viewer, where there is
no script context to read the bytes back from; from the origin the fetch is
same-origin, carries the session, and works for any content type.

### `POST /smart-scrape` → JSON

> **Unlisted.** Answers `404` unless the deployment runs with `RUNBROWSER_SURFACE=full`. See [unlisted endpoints](unlisted.md).

Get the page without deciding first whether it needs a browser.

```json
{ "url": "…", "format": "markdown-full", "forceBrowser": false }
```

It tries `/v1/fetch` — plain HTTP, no browser, a fraction of the cost — and
escalates to a real render only when that comes back blocked, empty, or
client-rendered. The response tells you which path it took:

```json
{ "url": "…", "method": "http", "status": 200, "content": "…" }
{ "url": "…", "method": "browser", "escalationReason": "thin_body_probably_js_rendered", "content": "…" }
```

`escalationReason` is worth reading rather than ignoring. `anti_bot_cloudflare`
and `thin_body_probably_js_rendered` are different facts about a target, and
both are worth knowing before you build a job around it. Set `forceBrowser`
when you already know.

### `POST /map` → JSON

> **Unlisted.** Answers `404` unless the deployment runs with `RUNBROWSER_SURFACE=full`. See [unlisted endpoints](unlisted.md).

What is on this site.

```json
{ "url": "…", "limit": 500, "includeExternal": false }
```

Two sources, reported separately, because neither is sufficient alone. The
sitemap is authoritative and often absent or stale; on-page links are always
there and only cover one page's worth. `sources.sitemap` versus `sources.page`
tells you which you got — a 40,000-URL sitemap and forty footer links are very
different starting points.

```json
{ "total": 47, "sources": { "sitemap": 0, "page": 53 }, "urls": [ … ] }
```

Same-origin only unless you ask otherwise, since a crawl seeded with every
outbound link is not a crawl of that site. Discovery runs inside the page, so
a sitemap behind a login is readable for the same reason the page was.

### `POST /crawl` → JSON

> **Unlisted.** Answers `404` unless the deployment runs with `RUNBROWSER_SURFACE=full`. See [unlisted endpoints](unlisted.md).

Walk a site and get every page back in one call.

```json
{ "url": "…", "maxPages": 10, "maxDepth": 2, "includeExternal": false }
```

The whole walk happens **inside one browser**. The obvious alternative — a loop
around `/content` — acquires and releases a browser per page, so a 25-page
crawl pays 25 cold starts. Here the browser is leased once and navigated
repeatedly, which is both cheaper and session-like: a cookie set on page one
still applies on page twelve.

It is synchronous and bounded (50 pages, depth 5, 150s), and it always tells
you why it stopped:

```json
{ "total": 6, "stoppedBecause": "maxPages", "queuedButNotVisited": 43, "pages": [ … ] }
```

`stoppedBecause` is `exhausted`, `maxPages`, `maxDepth` or `deadline`. *"Did I
get everything?"* is the first question worth asking of a crawl and the
expensive one to get wrong, so it is never omitted. A page that fails to load
is recorded with an `error` and stepped over rather than ending the run. Each
page carries the `status` it came with, so a link to nowhere shows up as a `404`
and not as a page with little to say.

### `POST /download` → the file, as-is

> **Unlisted.** Answers `404` unless the deployment runs with `RUNBROWSER_SURFACE=full`. See [unlisted endpoints](unlisted.md).

Get a file a page links to, through that page's session.

```json
{ "url": "…", "selector": "a.report-download" }
{ "url": "…", "code": "return document.querySelector('a').href" }
```

Give it a selector whose `href`/`src` points at the file, or code that computes
the URL. The response is the bytes with their own content type, the server's
`Content-Disposition` when it sent one, and an `X-Runbrowser-Source-Url` header
naming what was actually fetched.

Cross-origin links work: it moves to the file's origin first, and follows any
redirect that origin performs — a link to `iana.org` that redirects to
`www.iana.org` is fetched from where it landed rather than failing CORS.

**One thing it cannot do:** a download built entirely in JavaScript, with no
URL to point at — a blob assembled in the page — is out of reach, and you get
a clear `404` saying so rather than an empty file.

### Primitives

> **Unlisted.** Answers `404` unless the deployment runs with `RUNBROWSER_SURFACE=full`. See [unlisted endpoints](unlisted.md).

On `api.runbrowser.dev`. These are the ones that make agent loops cheap.

### `POST /v1/fetch`

**Plain HTTP — no browser, no JavaScript.** Fast and billed against a
separate allowance rather than browser-time. For pages that need
rendering, use `/v1/extract` or a browser.

```json
{ "url": "…", "format": "markdown", "method": "GET",
  "headers": {}, "timeoutMs": 30000, "followRedirects": true }
```

`format` is `html` (default), `text`, `markdown` or `markdown-full`.

`followRedirects` defaults to `true`: the redirect chain is walked for you and
you get the page at the end of it. An HTTPS response is never followed to a
plain-HTTP one, so a fetch that started encrypted cannot be quietly walked off
TLS.

Set it to `false` and you get the redirect itself — `status` is the `301`/`302`
and `headers.location` is where it points. That is the mode you want when the
redirect *is* the answer: resolving a shortened or tracking link without
visiting the destination, checking whether a URL is canonical, or finding out
that a page is bouncing you to a login rather than serving you. It is also how
you see a chain hop by hop, which following collapses into a single status.

Two things to know. The response does not tell you where you landed, so with
following on, a URL that redirected is indistinguishable from one served
directly. And the [URL guard](errors.md) validates the URL you passed, not the
targets it redirects to — if you are fetching URLs supplied by someone else and
that distinction matters to you, turn following off and walk the chain
yourself.

`markdown` runs Readability first: you get the main article and none of the
site chrome, which is what you want for prose. That also means navigation
is stripped — including pagination links — so a listing page comes back
without the `Next` link you would need to keep crawling.

`markdown-full` skips Readability and converts the whole page. Use it for
listings, product grids, search results, and anything you intend to walk.

The response carries the body plus `status`, `headers`, and block detection
— `blocked`, `blockProvider`, `blockReason` — so an agent can tell "this
page is a Cloudflare wall" from "this page is empty" from "this page is a
404" without guessing. Check `status`: an error page is still a page, and
its body reads like ordinary content.

### `POST /v1/search`

```json
{ "q": "browser automation", "count": 10, "lang": "en",
  "phrase": false, "include_hosts": ["example.com"], "exclude_hosts": ["spam.example"] }
```

Note the field names: `q` and `count`, not `query` and `limit`.

`count` maxes at 20, and your plan caps it further: 3 on Free, 10 on Starter,
20 on Team and Business. Ask for more than your plan allows and you get your
plan's maximum rather than an error, so a downgrade never breaks a working
integration. The `X-RunBrowser-Max-Results` response header carries the cap
that was applied. Omit `count` entirely and you get your plan's maximum.

### `POST /v1/extract`

Renders the page in a real browser, then asks an LLM for exactly the
shape you asked for.

```json
{
  "url": "…",
  "schema": { "type": "object", "properties": { … }, "required": [ … ] },
  "instructions": "only in-stock items",
  "contentFormat": "markdown-full",
  "cookies": [ … ],
  "headers": { … },
  "waitForSelector": ".results"
}
```

`contentFormat` is worth knowing: `markdown` runs Readability first (right
for articles), `markdown-full` skips it and converts the whole
noise-stripped body (right for listings, grids and search results), `text`
and `html` do what they say. It cuts token cost 5–10x and makes small
models dramatically more accurate.

Counts against a separate monthly `/extract` allowance (25 / 100 / 600 /
3,000 by tier) on top of browser-time, because each call spends both a
browser and LLM tokens.

Returns `{data, usage, trace}`. Output is validated against your schema;
on a mismatch we retry once with the validation errors fed back, then
return 422 rather than handing you data that doesn't fit.

**`trace.screenshot_url` is `null`, and that is deliberate.** We don't keep
a picture of your page. Capturing one would mean loading the page a second
time — the extraction itself works from the text — so it would cost you an
extra page load, show you something the model never actually read, and, on
anything dynamic, potentially show different content than what you got
back. We'd rather not hold that, and you'd rather not pay for it.

If you need to see what the extractor saw, ask for it in your schema: a
field for the page title, a heading, the raw text of a section. That comes
from the same content the model read, so it actually answers the question
a screenshot only appears to.

Screenshot capture is off. If your use case genuinely needs it, get in
touch — where it is enabled, retention is bounded by construction and there
is no "keep forever".

---

## Metrics

`GET /metrics` on the gateway and `/actuator/prometheus` on the control
plane, both Prometheus format. Neither is routed publicly — they are for
whoever operates the box, and there is nothing here for you to call. Your
own usage is in the dashboard.
