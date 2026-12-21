# Unlisted endpoints

Checks run on a browser platform, and that platform can do more than checks
need: hand you a browser over CDP, keep it alive between connects, render PDFs,
scrape and crawl, and read the web for an agent. Those parts are unlisted.

**A RunBrowser account does not get them.** On runbrowser.dev the routes on this
page answer `404`, the same as a path that never existed. RunBrowser sells
checks, and these are not what a check needs from you. They are hidden rather
than removed, because checks still use some of them on the inside.

**They come back on a deployment you run yourself** with
`RUNBROWSER_SURFACE=full`. The gateway, the controlplane and the dashboard build
all read it, so set it for all three. The default is `testing`. Any other value
stops the gateway and the controlplane at startup, rather than have them guess
which you meant.

The guides linked below still describe how each one works, for that case.

## Driving a browser over CDP

| Route | Documented in |
|---|---|
| `wss://connect.runbrowser.dev?token=…` and `/devtools/*`, the CDP connect | [Connecting a browser](api-reference.md#connecting-a-browser), [Sessions](guide-sessions.md) |
| `/json`, `/json/*`, CDP discovery such as `/json/version` | Part of CDP; see [connecting a browser](api-reference.md#connecting-a-browser) |

## Sessions

| Route | Documented in |
|---|---|
| `POST /v1/sessions`, `GET /v1/sessions` | [Sessions](api-reference.md#sessions), [the sessions guide](guide-sessions.md), [stable sessions](platform-concepts.md#stable-sessions) |
| `GET /v1/sessions/{id}/recording` | [Recording](api-reference.md#get-v1sessionsidrecording), [session recording](platform-concepts.md#session-recording) |
| `POST /v1/sessions/{id}/close` | [Close](api-reference.md#post-v1sessionsidclose) |
| `POST /v1/sessions/{id}/viewer-token` | [Viewer token](api-reference.md#post-v1sessionsidviewer-token), [the live viewer](guide-viewer.md), [live viewer](platform-concepts.md#live-viewer) |

A live viewer link is minted from a session, so watching a browser you drive
yourself goes with them.

## REST shortcuts

All on `connect.runbrowser.dev`. `POST /screenshot` is still served.

| Route | Documented in |
|---|---|
| `POST /pdf` | [REST shortcuts](api-reference.md#rest-shortcuts), [a PDF](guide-capture.md#a-pdf) |
| `POST /content`, `POST /scrape`, `POST /function`, `POST /export` | [REST shortcuts](api-reference.md#rest-shortcuts) |
| `POST /smart-scrape`, `POST /map`, `POST /crawl` | [REST shortcuts](api-reference.md#rest-shortcuts), [crawling a site](guide-crawling.md) |
| `POST /download` | [REST shortcuts](api-reference.md#rest-shortcuts), [recipes](recipes.md#fill-in-a-form-and-grab-the-file-it-generates) |

## Reading the web

| Route | Documented in |
|---|---|
| `POST /v1/fetch` | [`/v1/fetch`](api-reference.md#post-v1fetch) |
| `POST /v1/search` | [`/v1/search`](api-reference.md#post-v1search) |
| `POST /v1/extract` | [`/v1/extract`](api-reference.md#post-v1extract), [structured extraction](guide-extract.md) |
| MCP tools `fetch`, `search`, `extract` | [MCP tools](mcp.md#tools). Left out of `tools/list`, and calling one returns "unknown tool". The `browser_*` tools stay |
| The dashboard's **Fetch** page | Not documented; the dashboard leaves it out |

## Built on the above

These describe clients and examples that call the routes above, so they are
unlisted with them:

- [SDKs](guide-sdk.md), apart from `screenshot`
- [Integrations](guide-integrations.md): the LangChain tools, and the n8n
  operations other than Screenshot
- [Recipes](recipes.md), apart from the MCP part of giving an agent the browser
  as a tool

## Connecting over CDP

What the quickstart used to show. With the full surface on, one line changes in
a Playwright or Puppeteer script and it runs on these browsers instead of
yours:

```ts tab=TypeScript
import { chromium } from 'playwright';

const browser = await chromium.connectOverCDP(
  `wss://connect.runbrowser.dev?token=${process.env.RUNBROWSER_API_KEY}`,
);
const page = await browser.newPage();
await page.goto('https://example.com');
await page.screenshot({ path: 'out.png' });
await browser.close();
```

```python tab=Python
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.connect_over_cdp(
        f"wss://connect.runbrowser.dev?token={os.environ['RUNBROWSER_API_KEY']}"
    )
    page = browser.new_page()
    page.goto("https://example.com")
    page.screenshot(path="out.png")
    browser.close()
```

Puppeteer is the same idea:

```ts
import puppeteer from 'puppeteer-core';

const browser = await puppeteer.connect({
  browserWSEndpoint: `wss://connect.runbrowser.dev?token=${process.env.RUNBROWSER_API_KEY}`,
});
```

Selectors, waits and assertions stay as they are. If the connection is
refused, the reason is in the status: see
[connecting a browser](errors.md#connecting-a-browser).

A **stable session** is driven the same way, but its connect URL carries the
session id rather than a credential, so it needs your key appended.
[Sessions](guide-sessions.md) explains the two shapes.

**Browser time is billed by the second**, from the moment a browser is
provisioned to the moment it is released, so one browser driven for an hour
costs the same as sixty one-minute scripts. The meter stops when your CDP
connection closes, unless you asked for a
[stable session](platform-concepts.md#stable-sessions): that keeps the browser parked and
keeps billing until it is closed or idles out.
