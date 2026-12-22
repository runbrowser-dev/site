# Unlisted API

A RunBrowser account gets `404` from every endpoint on this page; see
[unlisted endpoints](unlisted.md). These are what the browser platform under
the checks offers besides them, and they answer only on a deployment that runs
with `RUNBROWSER_SURFACE=full`.

## Connecting a browser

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

## Sessions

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

## Browser contexts in a session

> **Unlisted.** Sessions answer `404` unless the deployment runs with `RUNBROWSER_SURFACE=full`. With checks, use `contextId` and `savesContext` on [`POST /v1/checks`](api-reference.md#post-v1checks) instead.

Pass a [browser context](api-reference.md#browser-contexts) at session create:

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

## REST shortcuts

> **Unlisted.** All of these but [`/screenshot`](api-reference.md#screenshots) answer `404` unless the deployment runs with `RUNBROWSER_SURFACE=full`. See [unlisted endpoints](unlisted.md).

One-shot HTTP endpoints on `connect.runbrowser.dev`, for when you want a
result rather than a browser. Each one provisions a browser, does the work,
and releases it. The body shapes follow the conventions common to this class
of service, so a script written against another one usually needs only a
change of host.

`/pdf`, `/content` and `/scrape` take the same body as
[`/screenshot`](api-reference.md#screenshots): **either** a `url` to load **or** `html` to
render directly, plus `waitForTimeout`, `cookies` and `headers`. `html` is what
you want for documents you generated yourself: an invoice, a report, an OG
image. Publishing a customer's billing details to a public URL just to turn
them into a PDF is not a step anyone should have to take.

```json
{ "html": "<h1>Invoice INV-2026-0001</h1>…", "options": { "printBackground": true } }
```

Check `X-Runbrowser-Page-Status` on these too, [as on `/screenshot`](api-reference.md#screenshots).

### `POST /pdf` → `application/pdf`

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

## Primitives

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
