# Screenshots

A picture of any page, in one call.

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
await fs.writeFile('page.png', Buffer.from(await res.arrayBuffer()))
```

## Choose what is in it

| You want | Send |
|---|---|
| The whole page | `"options": { "fullPage": true }` |
| One element | `"options": { "selector": "#pricing" }` |
| Your own HTML | `"html": "…"` instead of `url` |
| To be signed in, or past a consent box | `"cookies": [{ "name": "session", "value": "…" }]` |

## Good to know

- **A picture of an error page is still a picture.** The call answers `200`. Read
  the page's own status in the `X-Runbrowser-Page-Status` header.
- **A full page is scrolled first**, so images that load late are in it. That can
  take 6 seconds.

All options are in the [API reference](api-reference.md#post-screenshot-imagepngjpegwebp),
and failures in [errors](errors.md#screenshots).
