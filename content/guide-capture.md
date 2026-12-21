# Screenshots

Turn a page — or HTML you already hold — into an image in one call.
No browser to drive, no fleet to run: `POST` the request to
`https://connect.runbrowser.dev/screenshot`, get the bytes back with the
right `Content-Type`.

It takes **either** a `url` to load **or** `html` to render directly. Inline
`html` is for documents you generated yourself — an invoice, a report, an OG
image — so you never have to publish a customer's billing details to a public
URL just to render them.

## A screenshot

```bash tab=cURL
curl -X POST https://connect.runbrowser.dev/screenshot \
  -H "Authorization: Bearer $RUNBROWSER_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{ "url": "https://example.com", "options": { "fullPage": true } }' \
  --output page.png
```

```ts tab=TypeScript
const res = await fetch('https://connect.runbrowser.dev/screenshot', {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${process.env.RUNBROWSER_API_KEY}`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({ url: 'https://example.com', options: { fullPage: true } }),
})
const buffer = Buffer.from(await res.arrayBuffer())
await fs.writeFile('page.png', buffer)
```

**A full-page shot scrolls through the page first.** Most long pages only fetch a
picture when it is about to be seen, so a capture of the whole page used to show
empty boxes below the first screen or two. Now the page is scrolled through the
way a reader would, and the capture waits for the pictures that set off. That
takes up to 6 seconds, and covers the first 40 screens, so a feed that keeps
growing as it is scrolled still ends.

**Clip to one element** with a selector — it captures the match even below the
fold, and takes precedence over `fullPage`. A selector that matches nothing is a
`400`, not a silent full-page shot.

```json
{ "url": "…", "options": { "selector": "#pricing-table", "format": "webp", "quality": 90 } }
```

**A picture of an error page is still a picture.** A page that answers 404, or
a bot wall that answers 403, comes back as a `200` with the image. The page's
own status is in the `X-Runbrowser-Page-Status` response header, so read it
before you trust what you got.

## Common options

The endpoint accepts the shared browser controls:

```json
{
  "url": "https://example.com",
  "waitForTimeout": 5000,
  "cookies": [{ "name": "session", "value": "…" }],
  "headers": { "X-Custom": "value" }
}
```

`cookies` default their scope to the page you're loading, so `{name, value}`
alone gets you past a consent wall or age gate in the same call.

See the full option table in the
[reference](api-reference.md#post-screenshot-imagepngjpegwebp), and what each
failure means in [errors](errors.md#screenshots).

## A PDF

> **Unlisted.** `POST /pdf` renders a page, or your `html`, to a PDF with the same options. It answers `404` unless the deployment runs with `RUNBROWSER_SURFACE=full`. See [unlisted endpoints](unlisted.md) and [the reference](api-reference.md#post-pdf-applicationpdf).
