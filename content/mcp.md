# MCP server

The gateway exposes an [MCP](https://modelcontextprotocol.io) endpoint at
`/mcp`, so any MCP-aware agent — Claude Desktop, Claude Code, Cursor,
OpenCode, a LangGraph node — can use a real browser as a tool with no SDK
and no glue code.

```
https://connect.runbrowser.dev/mcp     Authorization: Bearer ab_yourkey
```

Transport is Streamable HTTP (protocol `2025-06-18`, with `2025-03-26`
accepted for older clients).

## Connecting

Most desktop clients still launch MCP servers as subprocesses, so they
reach a remote server through the `mcp-remote` bridge:

```json
{
  "mcpServers": {
    "runbrowser": {
      "command": "npx",
      "args": [
        "-y", "mcp-remote",
        "https://connect.runbrowser.dev/mcp",
        "--header", "Authorization: Bearer ab_yourkey"
      ]
    }
  }
}
```

Clients with native remote-server support (including Claude Code via
`claude mcp add --transport http`) can point straight at the URL with the
same header.

For a site only your network reaches, add `?tunnel=<name>` to the URL
(`https://connect.runbrowser.dev/mcp?tunnel=staging`) and run
[`runbrowser-tunnel`](guide-tunnel.md) where the site can be opened. Every page
of that connection opens through it, and private addresses such as
`localhost` and `10.…`, refused otherwise, are allowed. Tunnels are on the
Business plan.

## Tools

Twelve tools, all driving one real Chrome that belongs to your MCP session:

| Tool | What it's for |
|---|---|
| `browser_navigate` | Open a URL in this session's persistent browser. |
| `browser_click` | Click the first element matching a CSS selector. |
| `browser_type` | Type into an element, optionally pressing Enter. Reports whether the page navigated, changed in place, or neither. |
| `browser_press_key` | Send a single key — Enter, Escape, Tab, an arrow — to the page or a focused element. |
| `browser_select_option` | Choose an option in a `<select>`, by value or by visible label. |
| `browser_wait_for` | Wait for a selector — or, with no selector, for the page to stop changing. |
| `browser_snapshot` | List the visible interactive elements, each with a selector you can reuse. |
| `browser_get_content` | Read the page, or one region of it, as text or HTML. |
| `browser_evaluate` | Run your own JavaScript in the page and get JSON back. |
| `browser_dismiss_consent` | Decline a cookie banner. Never accepts one. |
| `browser_screenshot` | PNG of the current page. |
| `browser_close` | Release the browser and stop the meter. |

> **Unlisted.** With `RUNBROWSER_SURFACE=full`, `tools/list` also has `fetch` (one URL over plain HTTP, no JavaScript), `search` (web search) and `extract` (URL + JSON Schema → structured JSON). On a RunBrowser account they are left out, and calling one returns "unknown tool". See [unlisted endpoints](unlisted.md).

### Landing on a page you've never seen

The awkward moment in browser automation is the first one: you are on a page,
you do not know its structure, and every tool wants a CSS selector you do not
have. Three tools exist for exactly that.

**Wait without naming anything.** `browser_wait_for` with no selector waits
for the page to stop changing — the DOM to settle and in-flight fetch/XHR to
finish. Use it when you cannot name an element to wait for, which on an
unfamiliar SPA is always. (`readyState` is no help: it goes `complete` before
the request that fills the page has even started.)

**Then look at what's there.** `browser_snapshot` lists the visible,
interactive elements with a ready-made selector for each:

```
12 interactive elements:
  [button] Flights
      selector: #\37
  [input/text] Where from?
      selector: input[aria-label="Where from?"]
```

Hand those selectors straight to `browser_click` or `browser_type`. It is far
cheaper than reading the HTML and guessing.

**Read only what you need.** `browser_get_content` takes a `selector`, so you
can pull one region instead of the whole document. On a real app that is the
difference between 1,400 characters and 120,000 — and the large number is
context you no longer have for reasoning.

**And when none of that fits, write the code.** `browser_evaluate` runs your
own JavaScript in the page and returns JSON:

```js
return [...document.querySelectorAll('li')]
  .filter(li => li.innerText.includes('CHQ'))
  .map(li => li.innerText.match(/€[\d,]+/)?.[0])
```

It is the escape hatch for anything the other tools do not cover. A DOM node
or other unserialisable value is reported as such rather than silently
arriving as `{}`.

### Cookie banners

`browser_navigate` declines consent banners automatically, so they stop
covering the page. It only ever chooses reject/decline — **never accept** —
because declining needs no authority from anyone, while agreeing to data
processing on your behalf is not ours to do.

A banner offering no way to say no is left alone and reported:

```
(a consent dialog is present and offers no decline option; it was left alone)
```

The same applies when refusal is hidden behind a settings page: that path
leaves the page you asked for, so it is named rather than followed. Call
`browser_dismiss_consent` directly if a banner appears later in a flow.

### Error pages

An error page looks like any other page to a reader, so the tools that can land
on one say when they have:

```
Loaded https://shop.example.com/gone
Title: The Lamp Shop
[HTTP 404 — the server says this is an error page]
```

Where the answer is 403, 429 or 503 and a bot wall is in the way, the line names
the wall instead:

```
[HTTP 403 — a bot wall (Cloudflare) is in the way, not the page]
```

What is on screen is then the wall, and the page behind it was never seen. We
don't get past walls: the site has to allowlist our egress IP.

That holds for a click or a form that led there, not only for
`browser_navigate`. It is not a failed call: the page is open and can be read.
An address that opens no page at all is one, with the reason:

```
the page could not be opened: the server refused the connection (net::ERR_CONNECTION_REFUSED)
```

For code, every tool that looked at a page returns its status in the result's
`_meta`:

```json
{ "_meta": { "page": { "httpStatus": 404, "failed": false } } }
```

`httpStatus` is the document's own, after redirects. `failed` means nothing
answered, and `httpStatus` is then 0. `wall` names the bot wall in the way,
such as `Cloudflare` or `DataDome`, and is absent when there is none.

### Alerts, confirm boxes and prompts

A dialog stops the page until it is answered, so every one is answered the
moment it opens, during the call that set it off, and reported with that
call's result:

```
Clicked #delete
The page showed a confirm box: "Delete this order?". Answered OK. Repeat the action with dialog: "dismiss" to answer Cancel.
```

The default is what a person who clicked that button means: OK to a confirm
box, the page's own suggestion to a prompt, and "leave" to a page that asks
before it is left. `browser_navigate`, `browser_click`, `browser_type`,
`browser_press_key` and `browser_select_option` take `dialog: "dismiss"` to
answer a confirm box or prompt with Cancel, and `dialogText` for what to type
into a prompt:

```json
{ "name": "browser_click", "arguments": { "selector": "#delete", "dialog": "dismiss" } }
```

An alert has only one button and is always acknowledged. For code, the dialogs
are also in `_meta.dialogs`, each with its `type`, `message` and `answer`.

A dialog the page opens on its own between calls, on a timer, is answered OK
as soon as it opens, and the next call says so:

```
Between calls the page showed a confirm box on its own: "Stay signed in?". Answered OK.
```

In `_meta.dialogs` it has `"betweenCalls": true`.

### Multi-step flows

Anything that loads content asynchronously needs `browser_wait_for` between
the action and the read — otherwise you are reading whatever happened to be
on screen when the call landed. `browser_type` with `submit: true` tells you
whether the page navigated, and names the URL it reached. A search that a
script answers without leaving the page is reported as having changed in
place, and the call returns once its requests have been answered. Only if
neither happened does it suggest clicking the submit button instead. A form
with more than one field and no submit button is one of those: browsers do not
send it on Enter.

When you already know the steps, let the action do the waiting. `browser_click`,
`browser_type`, `browser_press_key` and `browser_select_option` take a
`timeoutMs`:

```json
{ "name": "browser_click", "arguments": { "selector": "#next", "timeoutMs": 10000 } }
```

It waits up to that long for the element to appear, be enabled and be uncovered,
and acts as soon as it is. Afterwards it waits up to that long again for the
requests the action set off, so the next call sees the result rather than the
page as it was. Without `timeoutMs` the action happens at once, or fails at once.

A click that opens another page is always waited for, up to 45 seconds: the
browser cannot be asked anything until that page arrives.

## How sessions work

`initialize` returns an `Mcp-Session-Id`. Send it on every subsequent
request; the server ties it to one browser.

The browser is created **lazily**, on the first `browser_*` call, so
connecting starts nothing and costs nothing. Once it exists it counts like
any browser we run for you: your plan's browsers at once, its monthly
browser time and the idle timer all apply.

Each tool call reattaches to that browser, acts, and parks it again, so the
page, its cookies and a sign-in carry over from one call to the next.
While it is parked its idle timer runs, so a browser nobody calls is
released (see below).

Three things end a browser:

- `browser_close` — the polite path, and what the tool description tells
  the model to do when it's finished.
- `DELETE /mcp` with the session header — what a well-behaved client sends
  when the user closes it.
- Idle timeout — the browser's own idle window, plus a 30-minute sweep of
  MCP sessions nobody has touched.

A gateway restart drops MCP sessions. Clients get a `404` and
re-initialize, which the spec requires them to handle.

## Errors

Two kinds, deliberately distinguished:

- **Protocol errors** (JSON-RPC `error`) for unknown tools and malformed
  arguments — the call itself was invalid. `fetch`, `search` and `extract` are
  unknown tools unless the deployment runs with `RUNBROWSER_SURFACE=full`.
- **Execution failures** (a result with `isError: true`) for everything
  else: no element matched the selector, quota exhausted, page wouldn't
  load. The model sees the message and can adapt, where a protocol error
  would just abort.

Quota and concurrency rejections are phrased for a model rather than an
operator — "monthly browser-time quota exhausted (3600 of 3600 seconds
used)" rather than a bare 429.

## Security notes

- Every request is authenticated with your API key, and the org is
  re-checked on each call, so revoking a key kills its MCP sessions
  immediately and a leaked session id is useless to another org.
- Requests carrying an `Origin` header are refused unless it is on the
  allow-list. Real MCP clients aren't browsers and don't send one; this is
  the spec's DNS-rebinding guard.
- `GET /mcp` returns 405. There are no server-initiated messages, so
  there's no stream to open.

## Testing it

If you run the platform yourself, `make mcp` drives the whole surface
against a running stack: initialize, `tools/list`, every tool,
click-through navigation, a deliberate bad selector, then teardown.
