# Azure DevOps

Run checks in your pipeline, and turn the test plans you have into checks.

## In a pipeline

**Not published yet.** Until it is, use [one call](guide-github-actions.md#without-the-action)
in a script step. Importing test plans works without it.

```yaml
- task: RunBrowserChecks@0
  inputs:
    suite: 'Smoke'
    apiKey: '$(RUNBROWSER_API_KEY)'
```

`suite` is its name on the **Checks** page. Keep the key in a secret variable. The
step fails when a check fails, and needs the [Starter plan](plans.md) or higher.

When a page changed, the log links to
["real bug, or fine?"](guide-checks.md#real-bug-or-fine). On Team and up, answer
it and run the step again. On Starter the build goes on.

| Input | |
|---|---|
| `suite` | The suite, by name or id |
| `apiKey` | Your key, from a secret variable |
| `baseUrl` | Where the site is this time, such as [a pull request's preview](guide-github-actions.md#test-a-pull-requests-preview) |
| `failOnCheckFailure` | `false` only reports. Default `true` |

## Import your test plans

1. In Azure DevOps, make a personal access token with **Test Management (read &
   write)** and **Work Items (read)**.
2. Open **Settings → Azure DevOps** and fill in your organisation, project, the
   token, and where your app runs. We store the token encrypted.
3. Choose a test plan, a suite and a schedule, and press **Import suite**.

Each test case becomes a check. Its steps are the task, and its expected results
are what must be true. When you or a build run the whole suite, the results go back to your
test plan. Runs on a schedule don't, and neither do runs with a `baseUrl`.

| In Azure DevOps | Means |
|---|---|
| **Passed**, **Failed** | What the check found |
| **Blocked** | A changed page is waiting for your answer. On Free and Starter it says **Passed** |
| **NotApplicable** | The check could not finish. Open the run to see why |

## What is skipped

We name every case we skip, and why:

- a step that mentions email or a phone, because it may leave the browser
- no steps, or no expected results
- more than ten expected results. Split the case

## Good to know

- **Import again to update.** Only cases whose wording changed are worked out
  again.
- **Each case must stand alone**, without another case running first.
- **A case with parameters** uses only its first set of values.
- **One project at a time.** To change the token, disconnect and connect again.
  Your checks stay.

## Buying through Azure

Not live yet. When it is, a plan can go on your Azure bill.
