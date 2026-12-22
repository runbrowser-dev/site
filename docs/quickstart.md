# Quickstart

Describe a flow in one sentence, and it fails your build when it breaks.

A model works the flow out once, on real Chrome. Every run after that replays
the steps with no model in the loop, which is why a check is cheap enough to run
every hour and after every deploy. When the page changes under it, the check
works the steps out again and asks a person "real bug, or fine?", with the page
before and after. On Team and up, a build that runs it fails until somebody
answers.

The words used here (run, AI learning, suite) are explained in
[Concepts](concepts.md).

## 1. Get a key

Sign in at `https://app.runbrowser.dev` (magic link, no password), then
**API keys → Create**. The key is shown once and looks like `ab_…`.

Keep it in an environment variable. A key pasted into source ends up in git
history, and anyone who reads it there can spend your plan.

```bash
export RUNBROWSER_API_KEY=ab_…
```

## 2. Create a check

One sentence that says what to do and what must be true afterwards:

```bash
curl -X POST https://api.runbrowser.dev/v1/checks \
  -H "Authorization: Bearer $RUNBROWSER_API_KEY" \
  -H 'Content-Type: application/json' \
  -d '{
        "name": "Checkout still reaches payment",
        "task": "Go to shop.example.com, add the first product to the basket, go to checkout, and confirm the page shows a total and a card payment option.",
        "intervalMinutes": 60
      }'
```

```json
{
  "checkId": "…", "name": "Checkout still reaches payment",
  "task": "…", "intervalMinutes": 60, "enabled": true, "learned": false,
  "lastStatus": null, "lastRunAt": null, "nextRunAt": "2026-08-23T12:00:00Z",
  "consecutiveFailures": 0, "createdAt": "2026-08-23T12:00:00Z"
}
```

The part after "confirm" is what the check watches. Name something that has to
be true, such as a total, a status or a heading. A task that only says what to
do gives the check nothing that can fail. More in
[writing a good task](guide-checks.md#writing-a-good-task).

`intervalMinutes` is how often it runs on its own. The lowest your plan allows
is 60 minutes on Free, 15 on Starter and 5 on Team and Business. Keep the
`checkId` as `CHECK_ID` for the next step.

## 3. Read its first run

The first run starts within a minute. It is the one that uses a model to work
out the steps, so it takes longer than the runs after it. It then repeats the
steps straight away and keeps only what read the same both times.

```bash
curl https://api.runbrowser.dev/v1/checks/$CHECK_ID/runs \
  -H "Authorization: Bearer $RUNBROWSER_API_KEY"
```

```json
[
  {
    "runId": "…", "checkId": "…", "status": "passed",
    "detail": "learned in 4 step(s), watching 2 — confirmed by an immediate replay",
    "results": "[…]", "learnings": 1,
    "startedAt": "2026-08-23T12:00:00Z", "durationMs": 52000
  }
]
```

From here on every run is a replay with no model, and its `learnings` is 0.
`POST /v1/checks/$CHECK_ID/run` runs it now and answers with the run. Starting
runs with an API key, as that call and the rest of this page do, is on Starter
and up; on Free the call answers `403 not_in_plan`, and checks run on their
schedule and from the portal's **Run now**.

A run is `passed`, `failed`, `healed`, `drifted` or `error`. Two of them catch
people out:

- **`failed` is the finding.** Every step ran and the page now says something
  else, or the page answered with an error such as 404 or 500. A bot wall is
  named, and the run fails with "allowlist our egress IP".
- **`healed` is not a pass.** The page changed and another way through was
  found. The run carries a `reviewUrl` where a person answers
  ["real bug, or fine?"](guide-checks.md#real-bug-or-fine).

The full table is in [what can happen](guide-checks.md#what-can-happen).

## 4. Put it in a suite and run the suite

A suite is a group of checks that run together on one schedule. It is what a
build runs.

In the dashboard, open **Checks**, type a name for the suite and press
**+ Suite**. Then choose the suite in your check's row. The check now runs on
the suite's schedule.

Copy the suite's id from its header (the `id …` button), or ask the API:

```bash
curl https://api.runbrowser.dev/v1/suites \
  -H "Authorization: Bearer $RUNBROWSER_API_KEY"
```

```json
[ { "suiteId": "…", "name": "Checkout", "intervalMinutes": 60, "checkCount": 1,
    "createdAt": "2026-08-23T12:05:00Z" } ]
```

Then run it:

```bash
curl -X POST https://api.runbrowser.dev/v1/suites/$SUITE_ID/run \
  -H "Authorization: Bearer $RUNBROWSER_API_KEY"
```

```json
{
  "run": { "suiteRunId": "…", "passed": 1, "failed": 0, "total": 1, "passRate": 100,
           "startedAt": "2026-08-23T12:06:00Z", "durationMs": 8400 },
  "cases": [
    { "runId": "…", "checkId": "…", "name": "Checkout still reaches payment",
      "status": "passed", "detail": "…", "durationMs": 8400 }
  ],
  "fixesNeedApproval": true
}
```

The call is synchronous: it answers when every check in the suite has run, so
there is nothing to poll. Every check runs even after one fails.

On Team and up only `passed` counts as passed, so a changed page that nobody has
approved fails the suite, and `fixesNeedApproval` is `true`. On Free and Starter
a `healed` check counts as passed, `fixesNeedApproval` is `false`, and the
question is still asked in the portal.

It answers `200` even when a check failed, because the run itself worked. Read
`run.failed`.

## 5. Add it to CI

- [GitHub Actions](guide-github-actions.md): one step with your suite id and
  key.
- [Azure DevOps](guide-azure-devops.md): a pipeline task, and an import for the
  test plans you already have.

Any other CI can make the call itself and fail on the answer:

```bash
curl -sS --fail-with-body -X POST https://api.runbrowser.dev/v1/suites/$SUITE_ID/run \
  -H "Authorization: Bearer $RUNBROWSER_API_KEY" \
  | jq -e '.run.total > 0 and .run.failed == 0'
```

## What you're billed for

Plans are priced by runs. A run replays steps that are already known, so it is
cheap. Working a check out runs a model, the first time and again after a page
changed, so those are counted apart, as AI learnings. Each
plan also caps how many checks you have. On a paid plan, going past the allowance is billed up to a ceiling
rather than stopping your checks. See [plans and the month](concepts.md#plans-and-the-month) and
[going over](guide-checks.md#going-over).

## Next

- [Concepts](concepts.md) — runs, AI learnings, suites, sign-ins, tunnels and plans on one page
- [Checks](guide-checks.md) — what a check watches, heals, schedules and alerts
- [Autopilot](guide-autopilot.md) — run a task once and see the facts behind the answer
- [MCP server](mcp.md) — browser tools for any MCP-aware agent
- [API reference](api-reference.md) — every endpoint
- [Errors](errors.md) — every status code, what causes it, what to do

Driving a browser yourself over CDP, sessions and the scraping endpoints are
[unlisted](unlisted.md).
