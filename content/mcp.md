# MCP server

Give Claude, Cursor or any other MCP agent a real browser.

## Connect

In Claude Code:

```bash
claude mcp add --transport http runbrowser https://connect.runbrowser.dev/mcp \
  --header "Authorization: Bearer $RUNBROWSER_API_KEY"
```

In an app that starts MCP servers as programs, such as Claude Desktop:

```json
{
  "mcpServers": {
    "runbrowser": {
      "command": "npx",
      "args": [
        "-y", "mcp-remote", "https://connect.runbrowser.dev/mcp",
        "--header", "Authorization: Bearer ab_yourkey"
      ]
    }
  }
}
```

For a site only your network can open, add `?tunnel=staging` to the address and
run [the tunnel](guide-tunnel.md).

## Tools

| Tool | What it does |
|---|---|
| `browser_navigate` | Opens a page |
| `browser_snapshot` | Lists what can be clicked or filled in, with a selector for each |
| `browser_click` | Clicks, double-clicks or right-clicks |
| `browser_type` | Types, and can press Enter. Dates are written `2027-03-09` |
| `browser_press_key` | Presses a key, or several: `Control+K` |
| `browser_select_option` | Chooses from a dropdown |
| `browser_hover` | Points at something, for menus that open that way |
| `browser_drag` | Drags one thing to another, or a slider along its track |
| `browser_scroll` | Scrolls the page, or a box in it |
| `browser_upload` | Uploads a test file: `cv.pdf`, `photo.png` |
| `browser_tabs` | Lists the open tabs, goes to one, closes one |
| `browser_wait_for` | Waits for an element, or for the page to settle |
| `browser_get_content` | Reads the page, or one part of it |
| `browser_evaluate` | Runs your JavaScript and returns the result |
| `browser_dismiss_consent` | Declines a cookie banner |
| `browser_screenshot` | Takes a picture |
| `browser_close` | Closes the browser |

**On a page it has never seen,** an agent does best with `browser_wait_for`, then
`browser_snapshot`, then a click. Reading one part with `browser_get_content` and
a `selector` saves a lot of tokens.

**Naming an element.** A reference from the snapshot (`e12`), a CSS selector, or
`text=Save`. Add a place on it with `e12 @75%,50%`, reach into a frame with
`iframe[title="Booking"] >>> #save`, into a web component with
`my-login >> #save`, and point at the last screenshot with `@412,300`.

## What it tells the agent

- **Error pages.** The answer says `[HTTP 404 — the server says this is an error page]`,
  or names the bot wall in the way.
- **Dialogs.** They are answered OK, and the answer says so. If OK could delete
  something, send `"dialog": "dismiss"` with the action, the first time. For a
  prompt, `dialogText` is what to type.
- **Cookie banners.** Declined for you, never accepted. A banner with no way to
  decline is left alone and mentioned.

Your code can read the same from `_meta`: `page.httpStatus`, `page.failed`,
`page.wall` and `dialogs`.

## Waiting

Pass `timeoutMs` to anything that acts on an element. It waits for the element, acts,
then waits for what the action loads:

```json
{ "name": "browser_click", "arguments": { "selector": "#next", "timeoutMs": 10000 } }
```

## The browser

It starts with the first `browser_*` call, and keeps its page and sign-in between
calls. It closes with `browser_close`, after 10 idle minutes, or
after an hour (15 minutes on Free).

Idle time counts toward your [browser hours](plans.md#the-other-tools), so let the
agent close it.

After 30 idle minutes the MCP session ends too, and the next call answers `404`.
Clients connect again by themselves. See [errors](errors.md#mcp-server).
