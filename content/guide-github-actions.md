# GitHub Actions

Run your checks after every deploy, and fail the job when one does not hold.

> **Not published yet.** `runbrowser-dev/run-checks` is not on the GitHub
> Marketplace yet, so `uses:` will not find it. Until it is, make the call
> yourself: see [without the action](#without-the-action).

```yaml
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      # … the steps that deploy your site …
      - name: Run browser checks
        uses: runbrowser-dev/run-checks@v0
        with:
          suite-id: 00000000-0000-0000-0000-000000000000
          api-key: ${{ secrets.RUNBROWSER_API_KEY }}   # a secret, never inline
```

Copy the suite id from the suite's header on the **Checks** page. Create the key under
**API keys** and store it as a repository secret. Runs started with an API key
are on Starter and up; on Free the step fails with `403 not_in_plan`.

The step runs every check in the suite against the deployed site. It is
synchronous, so it takes as long as the slowest few checks and there is nothing
to poll: a step that returned at once and passed would be a step that can never
fail.

Every check runs even after one fails. Stopping at the first would report one
problem when there were four, and how bad it is is what you decide a rollback
on.

## What you see

A check that failed is an annotation on the run's summary page, with the step
that broke and why:

```
✗ Checkout reaches payment — step 3 (click #pay): the server answered HTTP 500
```

The job summary has a table of every check in the suite and the tally.

On Team and up, a page that changed and that nobody has approved fails the job
too, and its annotation links to where somebody answers
["real bug, or fine?"](guide-checks.md#real-bug-or-fine). The fix is a click,
not a commit. On Starter the same annotation is a warning, and the job passes:

```
? Checkout reaches payment — the page changed and a new way through was found …
  answer here: https://app.runbrowser.dev/dashboard/heals/…
```

A suite that checked nothing fails as well. Nothing failing is not the same as
everything holding.

## Inputs and outputs

| Input | Default | |
|---|---|---|
| `suite-id` | | The suite to run |
| `api-key` | | A RunBrowser API key, from a secret |
| `api-url` | `https://api.runbrowser.dev` | Only for a self-hosted deployment |
| `fail-on-check-failure` | `true` | `false` reports failures as warnings and lets the job pass |
| `start-tunnel` | `false` | `true` starts a [tunnel](guide-tunnel.md) agent in the job, so the checks open the app it started |
| `tunnel-allow` | | With `start-tunnel`, what the agent may open, like `localhost:3000` |
| `tunnel` | | A tunnel for every check of this run; with `start-tunnel`, the name it takes |
| `connect-url` | `https://connect.runbrowser.dev` | Only for a self-hosted deployment |

| Output | |
|---|---|
| `passed`, `failed`, `total` | How many checks did what; on Team and up a changed page nobody has approved counts as failed |
| `pass-rate` | Whole percent |
| `needs-review` | Changed pages waiting for an answer before the job can pass (always 0 below Team) |

## Which site it checks

A check visits the address in its task, and the step does not change it. So a
suite checks one environment: point it at a stable address such as staging. A
preview deploy at a new address each time is not covered yet.

## Before it is deployed

The app this job started is on `localhost`, which no browser outside the
runner can open. With `start-tunnel: true` the step starts a
[tunnel](guide-tunnel.md) agent on the runner and every page of the run opens
from there:

```yaml
- run: npm start &          # the app, on localhost:3000
- name: Run browser checks
  uses: runbrowser-dev/run-checks@v0
  with:
    suite-id: 00000000-0000-0000-0000-000000000000
    api-key: ${{ secrets.RUNBROWSER_API_KEY }}
    start-tunnel: true
    tunnel-allow: localhost:3000
```

Write those checks against `http://localhost:3000`. The agent connects out, so
nothing on the runner is opened to the internet, and it is stopped when the
step ends. `tunnel-allow` keeps the run to the app; without it, a check could
open anything the runner reaches.

## Without the action

It is one call, so any CI can make it. A suite with a failed check still
answers `200`, because the run worked, so look at the answer:

```bash
curl -sS --fail-with-body -X POST https://api.runbrowser.dev/v1/suites/$SUITE_ID/run \
  -H "Authorization: Bearer $RUNBROWSER_API_KEY" \
  | jq -e '.run.total > 0 and .run.failed == 0'
```

The answer has a `run` with the tally and a `cases` list with each check's
`status` and `detail`. See [suites](guide-checks.md#suites-and-running-them-after-a-deploy)
for the rest.
