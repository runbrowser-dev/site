# GitHub Actions

One step after your deploy. The job fails when a check fails.

```yaml
- name: Run browser checks
  uses: runbrowser-dev/run-checks@v0
  with:
    suite-id: 00000000-0000-0000-0000-000000000000
    api-key: ${{ secrets.RUNBROWSER_API_KEY }}
```

Copy the suite's id from its header on the **Checks** page. Make a key under
**API keys** and save it as a repository secret. This needs the
[Starter plan](plans.md) or higher.

## What you see

Each problem is a note on the run, and the job summary lists every check:

```
✗ Checkout reaches payment: step 3 (click #pay): the server answered HTTP 500
? Search shows results: the page changed and a new way through was found
```

A `?` links to ["real bug, or fine?"](guide-checks.md#real-bug-or-fine). On Team
and up the job fails: answer, then run it again. On Starter it is only a warning.

## Test the app before it is deployed

The app your job just started is on `localhost`, where our browsers can't reach
it. Two more lines open it to them, and to nobody else (Business plan):

```yaml
- run: npm start &
- uses: runbrowser-dev/run-checks@v0
  with:
    suite-id: 00000000-0000-0000-0000-000000000000
    api-key: ${{ secrets.RUNBROWSER_API_KEY }}
    start-tunnel: true
    tunnel-allow: localhost:3000
```

Write those checks for `http://localhost:3000`.

## Good to know

- **A check opens the address in its task.** Preview deploys with a new address
  each time don't work yet.
- **A suite with nothing to check fails**, so an empty one can't look green.

## All settings

| Input | |
|---|---|
| `suite-id` | The suite to run |
| `api-key` | Your key, from a secret |
| `fail-on-check-failure` | `false` only warns. Default `true` |
| `start-tunnel` | `true` lets checks open the app this job started |
| `tunnel-allow` | What they may open, such as `localhost:3000` |
| `tunnel` | Use a [tunnel](guide-tunnel.md) you run yourself, by name |

| Output | |
|---|---|
| `passed`, `failed`, `total` | How many checks |
| `pass-rate` | Percent |
| `needs-review` | Changed pages the job is waiting on |

## Without the action

Any build can make the call. It answers `200` even when a check failed, so read
the result:

```bash
curl -sS --fail-with-body -X POST \
  "https://api.runbrowser.dev/v1/suites/run?name=Checkout" \
  -H "Authorization: Bearer $RUNBROWSER_API_KEY" \
  | jq -e '.run.total > 0 and .run.failed == 0'
```
