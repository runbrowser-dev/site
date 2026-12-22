# Concepts

The words these docs use, and how they fit together, on one page. Each section
links to the guide with the detail.

## Checks

A **check** is a name, a **task** and a schedule. The task is one sentence
that says what to do and what must be true afterwards:

> Open shop.example.com, add the first product to the basket, go to checkout,
> and confirm the page shows a total and a card payment option.

The part after "confirm" is what the check is for. A task that only says what
to do gives the check nothing that can fail. See
[writing a good task](guide-checks.md#writing-a-good-task).

A check's task can't be changed once it is made. To check something else, make
another check.

## Learning, and what a check watches

The **first run learns**. A language model drives a real Chrome through the
task one move at a time, and reads the page to find what the task asked about.
Then the steps are replayed straight away, and only what read the same both
times is kept. The check's page in the portal shows the result: each step it
takes, and what it watches.

What it watches is tied to an **element**, not to words anywhere on the page:
"the status beside the row labelled Checkout", say. A check is a regression
check. It asks "does the page still say what it said when this passed?", not
"is this value correct?". See
[what it ends up watching](guide-checks.md#what-it-ends-up-watching).

## Runs

A **run** is one check opening its pages once, whether its schedule, a suite
run, the portal or CI started it. After the first, every run is a **replay**:
the stored steps, with no language model, so it costs a browser for a few
seconds instead of tokens.

A replay waits for the page: for an element to appear and be usable, for what
a click set off, and for a value to settle. Nothing is judged on a page that
is still loading. See [a slow page is not a broken one](guide-checks.md#a-slow-page-is-not-a-broken-one).

Every run ends in one status:

| Status | Means |
|---|---|
| `passed` | Every step ran, and everything the check watches still holds |
| `failed` | Every step ran and the page now says something else; or the server answered with an error such as 404 or 500; or a bot wall stopped it; or the saved sign-in has expired |
| `healed` | A step could no longer be carried out, and another way through was found. It waits for a person: see below |
| `drifted` | A step could no longer be carried out, and no other way was found |
| `error` | The run could not be made: for example, the check's tunnel is not connected |

A check that fails, drifts or errors three times in a row **pauses itself**. A
run that passes, or resuming it, puts it back on its schedule.

## Re-derivations, and "real bug, or fine?"

When a step can no longer be carried out, the usual cause is that the markup
moved. The check works the journey out again with the model. That is a
**re-derivation**, and when it finds a way through, the run is `healed`. It uses
an [AI learning](#plans-and-the-month), as the first time did.

A heal is a **question**, never a silent fix. Somebody in your organisation is
asked "real bug, or fine?", with the page before and after, the old steps
beside the new ones, and anything the check would stop looking for:

- **It's fine.** The new steps become the check's steps.
- **It's a real bug.** The check keeps failing until the old steps work again.
- **No answer yet.** Every run reports `healed` again, with no model involved.

A failed assertion is never re-derived. If every step ran and the page says
something else, that is the finding, and the check is left as it is. See
[real bug, or fine?](guide-checks.md#real-bug-or-fine).

## Suites

A **suite** groups checks that belong together, such as everything checkout
needs. The schedule belongs to the suite, and every check in it runs on that
schedule.

A **suite run** runs every check now and answers with one result. It is
synchronous: the call returns when every check has run. This is what CI calls
after a deploy, through the [GitHub Action](guide-github-actions.md), the
[Azure DevOps task](guide-azure-devops.md) or one `curl`.

On Team and up, only `passed` counts as passed, so a page that changed and that
nobody has approved fails the build. This is **approve-the-fix**. On Free and
Starter, a `healed` check counts as passed, and the question is still asked.
See [suites](guide-checks.md#suites-and-running-them-after-a-deploy).

## Sign-ins

A check's browser starts with no cookies. To check pages behind a login, make a
**browser context** (a named, saved sign-in). Then:

- **One check signs in and saves to it.** That check's task holds the test
  account's sign-in details. When it passes, the cookies its browser ended with
  are saved. A failed sign-in never replaces a saved one that still works.
- **Every other check starts signed in from it**, and never sees the login page.

An expired sign-in fails the checks that start from it as `signed out:`, not as
a broken page. In a suite, the checks that sign in run first. Checks that start
signed in are on Starter and up. See [logging in](guide-checks.md#logging-in).

## Tunnels

A **tunnel** lets checks open a site that only your network reaches: a QA
environment behind a VPN, or the app a CI job has just started on `localhost`.
You run a small program, `runbrowser-tunnel`, on a machine that can open the
site. It connects out to us, so nothing is opened inbound. A check that names
the tunnel opens every page from there. Tunnels are on Business. See
[private sites](guide-tunnel.md).

## The egress IP

Every page a check opens on the internet is requested from **one fixed IPv4
address**, the same for every customer. If a bot wall or a firewall stops a
check, the failure names the wall and gives the address to allowlist. It is also
under **Settings → Endpoints**, and at `https://api.runbrowser.dev/egress`,
which needs no key. We don't solve CAPTCHAs or try to get round a wall. See
[letting our browsers in](guide-checks.md#letting-our-browsers-in).

## Dialogs

An alert, a confirm box or a prompt that a page opens is answered OK, as a
person who clicked meant it. A task that says to cancel ("click Delete, cancel
the confirmation, and confirm the order is still there") learns a step that
answers Cancel on every run. See [writing a good task](guide-checks.md#writing-a-good-task).

## Regions

**One region: the EU.** Every browser, and every byte of check data, stays
inside the European Union.

We name the union rather than the datacentre on purpose. The jurisdiction is
the part you can rely on, and the part your DPA and procurement questionnaire
ask about. The specific facility is an operational detail that may change.

Every run gets a fresh Chrome that has never seen anyone else's traffic, and is
destroyed when the run ends. See [device profiles](guide-device-profile.md) for
how our browsers present themselves.

## Plans and the month

Plans are priced by **runs**. A run replays known steps, so runs are cheap to
give. Working a check's steps out runs a model, so that has its own, smaller
allowance, counted in **AI learnings**: one each time a check is learned, the
first time or again after a page changed. A very long journey takes more than
one, up to nine. A replay takes none, and an attempt that finds no way through
counts too, because the model did the work.

| | Free | Starter | Team | Business |
|---|---|---|---|---|
| Price | €0 | €49/mo | €249/mo | €799/mo |
| Checks | 25 | 250 | unlimited | unlimited |
| Runs a month | 1,000 | 15,000 | 100,000 | 500,000 |
| AI learnings a month | 50 | 500 | 2,500 | 8,000 |
| Runs at once | 1 | 3 | 10 | 30 |
| Fastest schedule | hourly | 15 min | 5 min | 5 min |
| Runs from CI (with an API key) | — | ✓ | ✓ | ✓ |
| Checks that start signed in | — | ✓ | ✓ | ✓ |
| Approve-the-fix holds a pull request | — | — | ✓ | ✓ |
| Run recordings | — | — | ✓ | ✓ |
| Tunnel to private sites | — | — | — | ✓ |
| People | 1 | 3 | 10 | unlimited |

**Enterprise**, from €2,000 a month, is a contract: allowances sized to you,
an SLA and a DPA. Email [sales@runbrowser.dev](mailto:sales@runbrowser.dev).

- **The month is a calendar month.** Allowances reset at 00:00 UTC on the
  1st, which is also when a paid plan bills.
- **Going over doesn't stop your checks on a paid plan.** Extra runs are
  €0.004 and extra AI learnings €0.05, up to a ceiling that defaults to your
  plan's price. Set it under **Plan & billing → Limits & caps**; set it to zero
  and going over is refused. On Free the allowance is a hard limit: checks
  pause until the 1st. See [going over](guide-checks.md#going-over).
- **Runs from CI** means starting a check or a suite with an API key. On Free,
  checks run on their schedule and from the portal, and an API key that starts
  one gets `403 not_in_plan`.
- **A check's browser time is not counted.** The run is what you pay for,
  however long its browser stays open. Browser time is only counted for
  browsers you drive yourself, over [MCP](mcp.md) or `/screenshot`.

Full limits and what counts against them are in
[limits](guide-checks.md#limits).

## People

Everyone in an organisation shares its checks, keys and allowances. Owners
invite people by email under **Team**, and they sign in with a magic link. An
open invitation holds its seat until it is accepted, revoked or expires, which
is after 7 days.

There are two roles. An **owner** can also invite and remove people, change
roles and manage the plan and billing. A **member** can use everything else,
including answering "real bug, or fine?". An organisation always keeps at least
one owner.

Answering the question takes a signed-in person, on purpose. There is no API
for it: a pipeline that could approve its own heals would heal silently.
