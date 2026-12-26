# API reference

Send your key with every call: `Authorization: Bearer ab_…`

| Address | For |
|---|---|
| `https://api.runbrowser.dev` | Checks, suites, sign-ins, autopilot |
| `https://connect.runbrowser.dev` | Screenshots, tunnels, [MCP](mcp.md) |

The OpenAPI file is at `https://api.runbrowser.dev/v1/openapi.yml`. Failures are in
[errors](errors.md).

## Checks

What a check is, and how to write one, is in [the guide](guide-checks.md).

### `POST /v1/checks`

Makes a check. Only `name` and `task` are required.

```json
{
  "name": "Checkout reaches payment",
  "task": "Go to shop.example.com, add the first product to the basket, go to checkout, and confirm the page shows a total.",
  "intervalMinutes": 60
}
```

| Field | |
|---|---|
| `intervalMinutes` | How often it runs. Default 60. The fastest depends on [your plan](plans.md) |
| `contextId` | Start signed in from this [browser context](#browser-contexts). Starter and up |
| `savesContext` | `true` makes this the check that signs in and saves to `contextId` |
| `tunnel` | Open the site through this [tunnel](guide-tunnel.md). Team and up |

It answers with the check:

```json
{
  "checkId": "…", "name": "Checkout reaches payment", "task": "…",
  "intervalMinutes": 60, "enabled": true, "waitsForPlan": false, "learned": false,
  "lastStatus": null, "lastRunAt": null, "nextRunAt": "2026-08-23T12:00:00Z",
  "consecutiveFailures": 0, "createdAt": "2026-08-23T12:00:00Z",
  "suiteId": null, "contextId": null, "savesContext": false, "tunnel": null
}
```

`learned` turns `true` once the first run has worked out the steps.
`waitsForPlan` is `true` while the check is paused because of
[your plan](plans.md#when-you-go-over), and it starts again by itself.

### `GET /v1/checks`

Your checks. `GET /v1/checks/{checkId}` reads one.

### `PATCH /v1/checks/{checkId}`

Changes `name`, `intervalMinutes`, `enabled`, `contextId`, `savesContext` or
`tunnel`. Send `""` to clear a context or a tunnel. A new context makes the check
work out its steps again.

The task can't be changed. Make a new check instead.

### `DELETE /v1/checks/{checkId}`

Removes it.

### `POST /v1/checks/{checkId}/run`

Runs it now and waits for the result. Starter and up. For this run only:

- `?tunnel=name` goes through that tunnel.
- `?baseUrl=https://pr-123.example.com` does the steps there, for
  [a pull request's preview](guide-github-actions.md#test-a-pull-requests-preview).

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

| Field | |
|---|---|
| `status` | `passed`, `failed`, `healed`, `drifted` or `error`. [What each means](guide-checks.md#what-can-happen) |
| `detail` | What happened, in words |
| `results` | Each thing it watched, as JSON in a string |
| `learnings` | AI learnings used. Nearly always 0 |
| `reviewUrl` | Where a person answers "real bug, or fine?". Set when the page changed |

### `GET /v1/checks/usage`

This month's use. Money is in millionths of a euro, so `2500000` is €2.50.

```json
{ "plan": "Starter", "runsUsed": 15500, "runsIncluded": 15000,
  "learningsUsed": 510, "learningsIncluded": 500,
  "overageMicros": 2500000, "overageCapMicros": 49000000, "overageBilled": true }
```

## Suites

Make suites and put checks in them on the **Checks** page.

### `GET /v1/suites`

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

### `POST /v1/suites/{suiteId}/run`

Runs every check in the suite and waits for all of them. Starter and up.

```json
{
  "run": { "suiteRunId": "…", "passed": 6, "failed": 1, "total": 7, "passRate": 86,
           "startedAt": "2026-08-23T12:00:00Z", "durationMs": 41000 },
  "cases": [
    { "runId": "…", "checkId": "…", "name": "Checkout reaches payment",
      "status": "failed", "detail": "…", "results": "[…]", "durationMs": 9100,
      "healId": null, "reviewUrl": null }
  ],
  "fixesNeedApproval": true
}
```

**It answers `200` even when checks failed.** Read `run.failed`, which counts
everything that did not pass.

`fixesNeedApproval` is `true` on Team and up: a `healed` check then counts as
failed until a person approves it. Below that it counts as passed.

### `POST /v1/suites/run`

The same, by name: `?name=Checkout`. Upper and lower case don't matter. If two
suites share the name, it answers `409` and runs neither.

Both calls take `?tunnel=` and `?baseUrl=`, as one check does.

## Browser contexts

A saved sign-in, for [checks behind a login](guide-sign-in.md). It keeps cookies
only, and never gives them back.

### `POST /v1/contexts`

```json
{ "name": "qa-admin" }
```

```json
{ "contextId": "…", "name": "qa-admin", "hasState": false,
  "updatedAt": null, "createdAt": "2026-08-23T12:00:00Z" }
```

`hasState` turns `true` once something is saved in it.

### `GET /v1/contexts`

Your contexts, newest first. `DELETE /v1/contexts/{contextId}` removes one.

## Autopilot

[Autopilot](guide-autopilot.md) takes minutes, so you start a run and ask for the
result later.

### `POST /v1/agents/runs`

```json
{
  "task": "Go to news.ycombinator.com and give me the title of the top story.",
  "expect": [
    { "key": "top_story", "what": "headline of the number one story" },
    { "key": "site_name", "what": "the site's own name", "equals": "Hacker News" }
  ]
}
```

It answers `202` with a `runId`. `expect` is optional, up to 10 entries. An entry
with `equals` gets a verdict, one without gets a value.

### `GET /v1/agents/runs/{runId}`

```json
{
  "runId": "…", "status": "complete", "task": "…", "result": "The top story is …",
  "facts": "{\"top_story\":\"…\",\"site_name\":\"Hacker News\"}",
  "evidence": "{\"site_name\":{\"url\":\"https://news.ycombinator.com/\",\"quote\":\"Hacker News\",\"seenAt\":\"…\"}}",
  "verdicts": "{\"site_name\":\"passed\"}",
  "steps": 2, "startedAt": "2026-08-23T12:00:00Z", "durationMs": 9800
}
```

| Field | |
|---|---|
| `status` | `running`, `complete`, `failed`, `exhausted` (ran out of steps) or `abandoned` (interrupted on our side) |
| `facts`, `evidence`, `verdicts` | JSON in a string, with your own keys |
| `verdicts` | `passed`, `failed`, or `unresolved` when it was never found |

A fact with no `evidence` was not read from a page.

## Screenshots

### `POST /screenshot` → `image/png|jpeg|webp`

On `connect.runbrowser.dev`. The answer is the picture itself. Examples are in
[the guide](guide-capture.md).

| Field | |
|---|---|
| `url` or `html` | A page to open, or your own HTML. One of them |
| `options.fullPage` | The whole page, not just the first screen |
| `options.selector` | Only this element |
| `options.format` | `png`, `jpeg` or `webp`. Default `png` |
| `options.quality` | 1 to 100, for `jpeg` and `webp`. Default 80 |
| `options.viewport` | Screen size. Default `{ "width": 1280, "height": 720 }` |
| `cookies` | `[{ "name": "…", "value": "…" }]`, for this page |
| `headers` | Extra request headers |
| `waitForTimeout` | How long the page may take to load, in ms. Default 30000, at most 60000 |

The header `X-Runbrowser-Page-Status` has the page's own status, such as 404.

## Tunnels

On `connect.runbrowser.dev`. How to run one is in [private sites](guide-tunnel.md).

### `GET /v1/tunnels`

The tunnels connected now.

```json
{
  "tunnels": [
    { "name": "staging", "agents": 1, "connectedAt": "2026-12-21T08:00:00Z",
      "allow": ["qa.internal", "localhost:3000"], "from": "198.51.100.4" }
  ]
}
```

### `GET /tunnel/agent/{platform}`

Downloads the program. No key needed.

## Our address

### `GET /egress`

The address all our browsers come from, for your firewall. No key needed.

```json
{ "ip": "203.0.113.7" }
```

Hosting the platform yourself? It has [more endpoints](unlisted.md).
