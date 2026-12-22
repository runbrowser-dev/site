# Azure DevOps

Two halves, useful separately: run your checks from a pipeline, and turn the
test plans you already have into checks.

## Run checks from a pipeline

```yaml
- task: RunBrowserChecks@0
  inputs:
    suite: 'Smoke'
    apiKey: '$(RUNBROWSER_API_KEY)'   # a secret variable, never inline
```

`suite` is the suite's name as the **Checks** page shows it; upper and lower case
are the same. If two suites share a name the step fails and says so: rename one,
or use the suite's id from its header. Keep the key in a secret variable. Runs
started with an API key are on Starter and up; on Free the step fails with
`403 not_in_plan`.

The step runs every check in the suite against the deployed site and fails the
build if one does not hold. It is synchronous, so it takes as long as the
slowest few checks and there is nothing to poll — a step that returned
immediately and passed would be a step that can never fail.

Every check runs even after one fails. Stopping at the first would report one
problem when there were four, and how bad it is is what you decide a rollback
on.

On Team and up, a page that changed and that nobody has approved fails the
build too. The log says so, with a link to where somebody answers
["real bug, or fine?"](guide-checks.md#real-bug-or-fine):

```
? Checkout reaches payment — the page changed and a new way through was found …
  answer here: https://app.runbrowser.dev/dashboard/heals/…
```

Say it is fine and re-run the step: it passes. Say it is a bug and it stays red
until the site is fixed. On Starter the changed page counts as passed and the
build goes on; the question is still asked in the portal.

| Input | Default | |
|---|---|---|
| `suite` | | The suite to run, by its name or its id |
| `apiKey` | | A RunBrowser API key, from a secret variable |
| `apiUrl` | `https://api.runbrowser.dev` | Only for a self-hosted deployment |
| `failOnCheckFailure` | `true` | `false` reports the results without failing the build |

The task has no tunnel input. To check a site only your network reaches, run
[`runbrowser-tunnel`](guide-tunnel.md) on a machine inside it and name that
tunnel on the checks.

## Import test plans

Connect a project under **Settings → Azure DevOps**:

| | |
|---|---|
| Organisation address | `https://dev.azure.com/your-organisation`, or the older `https://your-organisation.visualstudio.com` |
| Project | Its name, as Azure DevOps shows it |
| Personal access token | With **Test Management (read & write)** and **Work Items (read)**. It is stored encrypted and never shown again |
| Where your app runs | The address every imported check starts from |

The token is checked when you save it, so a typo is caught then rather than by
results that never arrive. Then choose a test plan, a suite and how often it
runs, and import it.

A manual test case is already the shape a check takes:

| Azure DevOps | Here |
|---|---|
| Test Suite | Suite |
| Test Case | Check |
| Step actions, in order | the task |
| Step *Expected Result* | one entry on the checklist |
| Suite run | Test Run, posted back |

That checklist is better than what a check normally gets. Left alone, a check
pins whatever the first run could verify on the page. An imported case states
what a person decided ought to be true — the difference between "the page still
says this" and "the page says the right thing". A case passes only when the site
agrees with every expected result: another price fails, and one that nothing on
the page shows is an error.

Results are posted back as a Test Run on the plan's own test points, so outcomes
land on the plan your team already looks at rather than in a second tool. If they
cannot be sent, because the token expired for example, **Settings → Azure
DevOps** says why.

### What gets skipped, and why

Not every manual case can be a browser check, and pretending otherwise produces
a green that proves nothing. These are skipped, and each one is named:

- **A step needing something outside a browser** — reading an inbox, checking a
  database row, phoning someone.
- **No expected results anywhere** — there would be nothing to check.
- **No steps at all** — a title is not a test case.
- **More than ten expected results** — more than one check can watch. Split the
  case.

A skipped case is reported as skipped. It is never imported and quietly passed.

A case we ran but could not carry out comes back to Azure as **NotApplicable**,
not Failed. It did not find a bug, and one red case for something your software
did correctly is enough for a team to stop believing the rest of the run.

On Team and up, a case waiting for somebody to approve a changed page comes back
as **Blocked**. On Free and Starter it comes back as Passed, as it does here.

### Things worth knowing

- Manual cases rarely carry a URL — the tester knew the environment — so a
  **base URL** on the connection is prepended to every imported task.
- A case that depends on state left by an earlier case will not work alone.
- Parameterised cases import as one check against the first iteration.
  Data-driven expansion is not done yet.
- Each new check uses an [AI learning](guide-checks.md#limits) the first time it
  runs.
- Importing a suite again **updates** rather than duplicates. A case whose wording
  changed is learned again, because its journey may have changed too; the others
  keep their steps. The suite keeps the schedule it has here.
- One project can be connected at a time. To use a new token, disconnect the
  project and connect it again; the checks stay.

## Buying through Azure

RunBrowser is being prepared for Azure Marketplace; the listing is not live
yet. For most enterprises that matters more than it sounds: marketplace-billed
SaaS is MACC-eligible, so the purchase draws down an Azure commitment your
organisation has already made rather than needing a new supplier and a new
budget line.

A plan bought there is billed by Microsoft. Changing, suspending or cancelling it
in the Azure portal takes effect here by itself. It has no
[extra usage](guide-checks.md#limits): checks pause when the allowance runs out.
