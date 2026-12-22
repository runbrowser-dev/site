# Checks

Describe something a browser should be able to do, and how you would know it
worked. We work out the steps once, then repeat them on a schedule and tell
you when the answer changes.

```bash
curl -X POST https://api.runbrowser.dev/v1/checks \
  -H "Authorization: Bearer ab_…" -H 'Content-Type: application/json' \
  -d '{
        "name": "Checkout still reaches payment",
        "task": "Go to shop.example.com, add the first product to the basket, go to checkout, and confirm the page offers a card payment option and shows a total.",
        "intervalMinutes": 60
      }'
```

That is the whole setup. No selectors, no script, no runner to host.

## Why it is cheap enough to run hourly

The expensive part of automating a website is *discovering* the steps. A
language model is very good at that and far too expensive to keep in the loop
afterwards.

So it only runs once. The first execution of a check works the journey out and
stores it: the actual selectors that worked, and the assertions it established
along the way. Every run after that replays them with no model involved. That
is why check runs are measured in tens of thousands per month while autopilot
runs are measured in tens — a replay costs a few seconds of browser, not
tokens.

## What can happen

| Status | What happened | What we do |
|---|---|---|
| `passed` | Every step ran, every assertion held | Nothing |
| `failed` | Every step ran, and an assertion no longer holds. Or the site [answered with an error](#an-error-page-is-a-failure), or [no longer took the saved sign-in](#when-the-sign-in-has-expired) | **Tell you.** The check is left exactly as it is |
| `healed` | A step could not be carried out, and we found another way through | **Ask you: real bug, or fine?** Not a pass until you answer |
| `drifted` | A step could not be carried out, and we found no other way | **Tell you.** The check keeps its steps |

**Nothing on this list lets a check quietly accept a broken page.** A check that
re-derived itself on every failure would be worse than useless: it would adapt
around the regression it exists to catch, go green, and report that your site
is fine — and you would believe it, because it is a check.

So the two failures are treated as the different things they are. A step that
cannot be carried out means the markup moved under us; your site may well be
fine, so we work the journey out again and ask you about it. An
assertion that no longer holds means every step ran, the page rendered, and it
now says something else. That *is* the finding. Healing there would teach the
check to accept the new value, which is the one thing it must never do.

A check that fails, drifts or errors three times running pauses itself: it comes
off its schedule, so a check pointed at a site that has genuinely gone away
stops spending your allowance on it. A [safety limit of ours](errors.md) is not
counted as one of the three. Resume it and the counter resets. A run
that passes resumes it too. [It still counts in its suite](#a-check-that-paused-itself-still-counts).

## A slow page is not a broken one

A button that has not appeared yet looks like a button that was removed, and a
total that says "Loading…" looks like a wrong total. So nothing is judged on
the first look:

- **A step waits for its element** to appear, be enabled, and have nothing on
  top of it, such as a loading overlay.
- **Then it waits for what it set off**: the next page, or the answer to a
  request. In a wizard whose steps share one "Next" button, the second press
  comes after the first has been saved.
- **A value is read again until it is right.** If it never is, you are told what
  the page said at the end, not what it said while loading.

Each of those gets 10 seconds, and a page that is still opening gets 45. A quick
page costs nothing extra. A broken one is reported about 10 seconds later than
it would have been.

So a page that takes 12 seconds to show its total **fails**, and that is
deliberate: past some point slow is the finding. If you run the platform
yourself, `CHECKS_WAIT_SECONDS` moves that point (see the operator guide,
`docs/deploy.md`).

## An error page is a failure

A site's 404 page usually has the same name, menu and footer as every other page
on it, so a check that only read the page could go on passing while the product
it was about had gone. So after every step the check also looks at what the
server answered. A status of 400 or above fails the run, whatever the page says:

> step 2 (click #lamp): the server answered HTTP 404 Not Found

So does a server that does not answer. Neither is ever treated as a redesign:
there is no other way through a page that is not being served, so nothing is
worked out again and nobody is asked about it.

- **403, 429 and 503 get ten seconds to clear**, because some sites answer with
  them while they look a visitor over, and then let them in. Every other error is
  reported at once.
- **A bot wall still there after the wait is named**, and the run fails with
  *"a bot wall (Cloudflare) blocked the check: allowlist our egress IP
  203.0.113.7"*, with our real address. We don't solve walls or route around
  them, so the way past is for the site to let us in: see
  [letting our browsers in](#letting-our-browsers-in).
- **It is the page that counts**, not what the page loads. A missing image or a
  failed request from a script does not fail a check by itself.
- **The first run is held to the same rule.** If the address in the task answers
  with an error, the check fails and says so, and nothing is learned from that
  page.

**If a page is meant to answer with an error, say so in the task**, with the
number: *"Open shop.example.com/nothing-here and confirm it answers 404 and shows
a search box."* The same goes for an app whose host serves its inner pages with a
404. Only the status you name is accepted, and the number does not count as part
of an address or a price.

## Letting our browsers in

Every page a check opens is asked for from one IPv4 address, the same for every
check and every customer. If a bot wall, or the firewall in front of a QA
environment, stops a check, allowlist that address there.

You don't have to look it up when it matters: a check stopped by a wall names it
in the failure. It is also under **Settings → Endpoints** in the portal, and at
an address anyone can fetch without a key, for a pipeline that writes firewall
rules:

```bash
curl https://api.runbrowser.dev/egress
# {"ip":"203.0.113.7"}
```

- **It is IPv4 only.** Our browsers have no IPv6, so a rule for IPv4 covers them.
- **It is shared.** Every customer's checks come from it, so letting it in lets
  in any check pointed at your site, not only yours. Allowlist it on the hosts
  your checks open rather than everywhere.
- **Allowlisting reaches a site on the internet.** A QA environment that only
  answers inside your own network is out of reach whatever you allowlist. For
  that, run [the tunnel](guide-tunnel.md) on a machine inside it.

## Sites only your network reaches

A QA environment inside your network, a staging host behind a VPN, the app a CI
job has just started: run [`runbrowser-tunnel`](guide-tunnel.md) on a machine
that can open it, and name that tunnel on the check (**Opens the site from** in
the portal, `"tunnel"` in the API). Every page of the check then opens from
there, and the steps are the same whichever way it opens the site.

Tunnels are on the Business plan. Below it, naming one is a `403 not_in_plan`.

## Real bug, or fine?

When a step stops working, the cause is either a redesign or a bug. A checkout
button that moved into a menu and a checkout button that vanished while some
other route still works look the same to software: one step failed, and there is
a way round it. Only you know which was meant.

So a heal is a question. You get a link to a page showing:

- the page **before**, while the check still worked, and **after**, where it
  stopped;
- the old steps beside the new ones;
- anything the check would **stop looking for** if you say yes. A new route that
  works because it no longer checks the thing that broke is the easiest way to
  approve a bug by accident.

| Your answer | What happens |
|---|---|
| **It's fine** | The new steps become the check's steps, and the next run passes |
| **It's a real bug** | The check fails, and keeps failing, until the original steps work again. We do not look for a way round it |
| *No answer yet* | Every run re-checks the page with the new steps and reports `healed`. No language model is involved, so waiting costs nothing extra |

Until you say it is fine, the check's own steps do not change. If the page goes
back to how it was, the question withdraws itself. If a confirmed bug gets fixed
in a way that looks different from the original, press **It's fixed, but looks
different now** and the next run works the journey out afresh and asks again.

Answering takes a signed-in person. There is no API for it on purpose: a
pipeline that could approve its own heals would be one that heals silently.

**Making a pull request wait for the answer is on Team and up.** There, a
healed check fails its suite until somebody says it is fine. On Free and
Starter a heal counts as passed, since getting through a changed page is what
self-healing is for, and the question is still asked: the GitHub Action
reports it as a warning with the link instead of failing the build.

**About the pictures.** A passing check is photographed once a day, so there is
a "before" to show, and pictures are deleted after the same number of days as
every other artifact. If you run the platform yourself, pictures need artifact
storage (`EXTRACT_ARTIFACTS_RETENTION_DAYS`, in the operator guide); without it
you are still asked, with the steps but no pictures.

## Writing a good task

The task is doing two jobs: it says what to do, and it says what "worked"
means. It is also what a heal re-derives *from* — so write the intent, not the
steps.

**Good:**

> Go to status.example.com and confirm every service shows "Operational".

> Open app.example.com/billing and confirm the plan shows "Pro" and a next
> invoice date.

(That one [starts signed in](#logging-in), so its task begins where a signed-in
person would.)

**Bad:**

> Click the third button in the header.

The second one describes *our* implementation rather than your intent, so when
the header changes there is nothing left to re-derive from.

Name the thing that must be true. "Confirm the total is €98.44" gives the check
something to assert; "check the basket page" does not, and a check with no
assertions can only ever detect a page that fails to load.

**Dialogs** the site opens (an alert, a confirm box, a prompt) are answered
OK, as a person who clicked meant it. To answer one with Cancel, say so in the
task:

> Open the order at shop.example.com/orders/7, click Delete, cancel the
> confirmation, and confirm the order still shows "Paid".

The step that sets off that confirmation then answers Cancel on every run, and
the check's page shows it as "answers Cancel".

**Addresses** can be written with or without `https://`, and with a port:
`qa.example.com:4599/checkout` is opened as it reads. Without a scheme, a
public name gets `https://`, and `localhost`, an IP address or a private name
(`.internal`, `.local`, `.test`, `.lan`, `.corp`) gets `http://`. Write the
scheme when that guess is wrong for your site. A private name is only
reachable through [a tunnel](guide-tunnel.md) running where it resolves.

## What it ends up watching

You do not have to state an expected value. The first run reads the page, and
whatever it finds and can **verify against the page** becomes what the check
watches from then on.

So a task like *"open the status page and confirm every service reads
Operational"* pins the words that were actually there — `All Systems
Operational` — and every run after that re-checks them. Ask for a price and it
pins the price. This is a regression check: the question is not "is this value
correct" but "does the page still say what it said when this passed".

**If you do state one, the site has to agree from the start.** *"Confirm the Pro
plan costs €99"* on a page that says €89 is not learned as €89. The first run
fails and says what the page shows, and nothing is kept until a run finds the
two agree. The comparison is by meaning, so *"99 euros"* and `€99` are the same.
It happens when steps are worked out, not on every run.

A few consequences worth knowing.

**It watches the element, not the words.** A value is tied to the element it
was read from — the status beside the row labelled *Claude Code*, say — and
every run finds that element again in the page's accessibility structure and
reads what it says now. A failure tells you exactly that: *span "Claude Code"
now reads "Major Outage" instead of "Operational"*.

This matters more than it sounds. A check that merely searched the page for
"Operational" would be satisfied by any *other* service being operational, and
would pass straight through the outage it was set up to catch. Reading the
element cannot be fooled that way: the same word appearing eighteen times
elsewhere on the page changes nothing about what this element says. **Check** →
**What it watches** shows the element each value is tied to. Where a page's
structure offers no usable element, the check falls back to watching the words
in place, and says so.

**Nothing is kept unless it can fail.** Before a value is pinned, the page is
rewritten with that value removed and the assertion is run against it. If it
still holds, it is satisfied by a page where the fact is *false* — so it is not
an assertion at all, and it is thrown away rather than shipped as a check that
reports green forever.

**And nothing is kept unless it holds.** The first run learns the steps and
then immediately repeats them. Values that read differently seconds apart — an
uptime figure, an incident banner, a relative time — are dropped, and the check
tells you which. If nothing survives, it is an error rather than a check.

Between them: a check that exists can fail, and a check that exists passes on a
page nobody changed. Neither costs a language model; both cost seconds.

**A run that verifies nothing is an error, not a pass.** If the steps work but
nothing it reported could be found on any page it read, the check is reported
as an **error** rather than sitting green for ever while proving only that a
page loads. That usually means a task that says what to *do* without naming
anything to look for:

| | |
|---|---|
| ✗ | "Open the basket page" |
| ✓ | "Open the basket and confirm the total is €98.44" |

## Logging in

Most of what is worth checking on a QA environment is behind a login, and a
check's browser starts with no cookies. So one check signs in and saves the
sign-in, and the others start from it. Checks that start signed in are on
Starter and up.

In the portal, name one under **Checks → Saved sign-ins**, then pick it on the
new-check form: "signs in and saves to qa-admin" for the check that signs in,
"starts signed in as qa-admin" for the rest. The panel shows whether anything
is saved in it yet and when, and which check signs in to it.

With the API, first make a [browser context](api-reference.md#browser-contexts) to keep it in:

```bash
curl -X POST https://api.runbrowser.dev/v1/contexts \
  -H "Authorization: Bearer ab_…" -H 'Content-Type: application/json' \
  -d '{"name": "qa-admin"}'
```

Then the check that signs in, with `savesContext`:

```json
{
  "name": "QA admin can sign in",
  "task": "Go to qa.shop.example/login, sign in as qa-admin@shop.example with password …, and confirm the dashboard greets QA Admin.",
  "contextId": "…",
  "savesContext": true,
  "intervalMinutes": 60
}
```

And every check that needs the sign-in, with the same `contextId` and nothing
else. Its task starts where a signed-in person would:

```json
{
  "name": "Invoice shows its total",
  "task": "Open qa.shop.example/invoices/42 and confirm it shows a total.",
  "contextId": "…"
}
```

**The check that signs in starts signed out, every time.** When a run passes,
the cookies its browser ended with replace the saved ones. A run that does not
pass, because the password changed, the sign-in page moved or the site is down,
leaves the saved sign-in as it was and fails like any other check. A broken
sign-in never replaces one that still works.

**Every other check starts with those cookies**: the run that works its steps
out, every replay, and every re-derivation after the page changes.

Because the sign-in is a check, it renews itself on its schedule, and when
signing in breaks, the check that fails is the one about signing in. Run it
more often than the site's sign-ins last. In a [suite](#suites-and-running-them-after-a-deploy)
the checks that sign in run first and the rest wait for them, so every build
starts from a sign-in made for it.

Use an account made for testing. The task is stored as written, and a language
model reads it when the steps are worked out: on the first run, and again if
the sign-in page changes. Replays have no model in them.

One check saves into each context. Two roles, say an admin and a customer, want
a context and a sign-in check each.

**Signing in costs you no check.** A check that signs in is left out of your
plan's [limit](#limits) while an active check starts from what it saves. One
that nothing starts from counts like any other. Its runs do count towards the month's runs, so run it as
often as the site's sign-ins need and no more: daily is about 30 runs a month.

`PATCH /v1/checks/{checkId}` takes `contextId` (`""` to start signed out) and
`savesContext`. Changing either forgets the steps, and the next run works them
out again from the new start: a journey learned signed out goes through a
sign-in page that a browser starting signed in never sees.

### When the sign-in has expired

A check that started signed in, did not pass, and stopped on a page asking for
a password reports that, rather than the step it could not carry out:

```
✗ Invoice shows its total — signed out: the site did not take the saved sign-in
  "qa-admin" (saved 3 hours ago) and asked for a password. Run "QA admin can
  sign in" to sign in again. It runs every hour; if this site's sign-ins
  last less than that, run it more often. Where it stopped: step 2 (click
  #lines) did not land: …
```

It is `failed`, and nothing is worked out again: the page did not change, the
sign-in did. If the check that signs in failed its last run, the message says
that instead, since fixing it is what renews the sign-in.

A check whose context nothing has been saved into yet does not start: it is an
`error` that names the check that saves it, and spends no browser and no model.
So does one whose context was deleted.

**Limits.**

- Cookies only. A site that keeps its sign-in in `localStorage` will not stay
  signed in; see [browser contexts](api-reference.md#browser-contexts).
- A sign-in page is recognised by a password field, hidden ones included. One
  that asks only for an email and sends a link has none, and a check that lands
  on it fails as whatever went wrong there.
- A second factor stops the check that signs in: nothing can type the code from
  someone's phone. Give the test account none, or let your QA environment skip
  it for that account.

## Scheduling

`intervalMinutes` is floored at your plan's fastest schedule, on a check or a
suite: hourly on Free, every 15 minutes on Starter, every 5 on Team and
Business. Asking for less is a `400 schedule_too_frequent` that says the
fastest. A schedule set before a downgrade is kept, but the check runs no
sooner than the new plan allows. Nothing runs more often than every 5 minutes:
below that a run has not finished before the next is due.

A check in a suite takes the suite's cadence; changing the suite's moves every
member with it. Otherwise the number on the group would be a promise some of
its checks did not keep.

Runs are claimed before they start, so a slow run never gets a second copy
started underneath it, and a redeploy mid-run costs you that run rather than the
schedule — the next tick picks it up from the database.

## Limits

| | Free | Starter | Team | Business |
|---|---|---|---|---|
| Checks | 25 | 250 | Unlimited | Unlimited |
| Runs a month | 1,000 | 15,000 | 100,000 | 500,000 |
| AI learnings a month | 50 | 500 | 2,500 | 8,000 |
| Runs at once | 1 | 3 | 10 | 30 |
| Fastest schedule | hourly | 15 min | 5 min | 5 min |
| Runs from CI | — | ✓ | ✓ | ✓ |
| Checks that start signed in | — | ✓ | ✓ | ✓ |
| A pull request waits for approve-the-fix | — | — | ✓ | ✓ |
| Tunnel to private sites | — | — | — | ✓ |
| People | 1 | 3 | 10 | Unlimited |

Runs and AI learnings are counted by calendar month: **the allowance resets
at 00:00 UTC on the 1st**, which is also when a paid plan bills. **Runs from CI** means starting a check or a suite with an API
key, which is what the [GitHub Action](guide-github-actions.md) and the Azure DevOps
task do; on Free, checks run on their schedule and from the portal, and an API
key that starts one gets `403 not_in_plan`. A run is one check opening its
pages once, whether the schedule, a suite run or the portal started it.

A check that [signs in](#logging-in) for others is not counted in the first row.
A check you pause gives its place up; one that
[paused itself](#a-check-that-paused-itself-still-counts) keeps it, because it
comes back on its own when it passes. Switching a check back on, and importing
from Azure DevOps, stop at the limit like creating one does.

**Runs at once** are a plan's checks running together, however they were
started. A suite on Starter runs three of its checks at a time; past that a
run waits its turn, and the scheduler leaves a busy organisation's due checks
for the next tick rather than queueing them. **People** counts members and
invitations not yet answered, so an invitation holds its seat until it is
accepted, revoked or expires.

The runs are a pool. Twenty-five hourly checks on Free use 1,000 runs in under
two days, and then pause until the 1st; the same checks daily use about 750 a
month. On Starter, a check every 15 minutes is about 2,900 runs a month.

**AI learnings are counted separately** because they are the only expensive
part. A run replays steps that are already known; learning a check runs a
language model, which is around a hundred times the price. What counts:

- **Every time a check's steps are worked out**: the first time, after you
  change its task, and again when a page changed. That includes a time that
  finds no way through, because the model did the work either way.
- **Most take one.** A very long journey takes two or more, and none takes more
  than nine: past that the check stops and says to split the task into shorter
  ones. A run in the list says how many it used.
- **Replays take none**, and neither does a run that asks "real bug, or fine?"
  again.
- **Deleting a check does not give its learnings or runs back.**

When none are left, checks that are already learned go on running. A new check
cannot be learned, and one whose page changed reports the drift and keeps its
steps. Something learned again so often that this happens is being rebuilt
faster than any check can track it.

If a downgrade leaves a check asking for something the new plan does not have,
such as starting signed in or a tunnel, its next run says so and the check
pauses itself rather than spending a run on the same refusal every hour.

## Going over

**Your checks do not stop when the allowance runs out.** Monitoring that goes
quiet when you grow goes quiet exactly when you need it, so on a paid plan the
allowance is where billing starts, not where the product stops:

| | |
|---|---|
| Extra check run | €0.004 |
| Extra AI learning | €0.05 |

Both are deliberately more than any plan works out at per run, so once you
regularly need the next tier's runs, moving up is cheaper than paying overage on
the one below. A learning
costs more because it costs *us* more in kind: a run replays steps that are
already known, a learning runs a language model.

**Owners get an email at 80%** of the runs, the AI learnings and the ceiling
below, once a month for each, saying what happens next.

**Extra usage is invoiced once the month is over**, on the 1st, as an invoice of
its own to the card the plan is paid with. It says how many of what, and at
which price. If you changed plan during the month, each part of it goes by the
plan you had then. While such an invoice is unpaid, no more extra usage is run:
the plan and its allowances go on as before.

A plan bought through Azure Marketplace has no extra usage: checks pause at the
allowance until the 1st, or until you move up a tier in the Azure portal.

**There is a ceiling, and it defaults to your own plan price.** Overage cannot
more than double your bill unless you deliberately raise it. Set it to zero and
overage is refused entirely — your checks pause at the allowance and the bill
is fixed to the cent, which is the right answer if you need to predict it. A run
that is refused does not count.
Lowering it stops what comes after; what was already used is still billed. A
suite run fails while they are paused, because nothing was checked.

`GET /v1/checks/usage` shows where you are:

```json
{ "plan": "Starter", "runsUsed": 15500, "runsIncluded": 15000,
  "learningsUsed": 510, "learningsIncluded": 500,
  "overageMicros": 2500000, "overageCapMicros": 49000000, "overageBilled": true }
```

Amounts are micro-EUR — €2.50 of overage against a €49.00 ceiling. Cents cannot
represent a €0.004 charge without rounding a real one to nothing.

The free plan has nothing to bill against, so there the allowance is still a
wall: checks pause, and the check is fine — the month is not.

## Suites, and running them after a deploy

A flat list stops being readable somewhere around twenty checks. Group them
into a **suite** — everything that has to work for checkout, or for signup.

**The schedule belongs to the suite.** Every check in it runs on the suite's
cadence, and moving a check into one adopts that cadence. A group of checks
that belong together almost always wants a single frequency, and saying it once
on the group is the version somebody can read — "Checkout, every 15 minutes,
seven checks" answers what runs when in one line. A check outside any suite
keeps its own, because it has no group to inherit from.

Then you can run the whole group at once and get a single result. On Team and
up only `passed` counts as passed: a page that changed and that nobody has
approved fails the run. Below Team a `healed` check counts as passed too, and
the result says so with `"fixesNeedApproval": false`. Either way a check that
left no result fails it.

```
Checkout · 6 passed · 1 failed of 7 · 86%
  ✓ Basket accepts a product
  ✓ Basket shows the right total
  ✗ Checkout reaches the payment step
        expected "Pay by card" · page says nothing
```

The schedule answers "is the site working" eventually. A suite run answers it
in the ten minutes after a release, which is when you are actually asking. Both
write to the same history, so "has this ever passed" has one place to look.

```bash
curl -X POST https://api.runbrowser.dev/v1/suites/{suiteId}/run \
  -H "Authorization: Bearer ab_…"
```

Or by its name: `POST /v1/suites/run?name=Smoke`.

That is the call a deploy pipeline makes. It is **synchronous** — a step that
returns immediately and passes is a step that can never fail, which is worse
than not having it — so expect it to take as long as the slowest few checks in
the suite. Every check runs even after one fails: stopping at the first would
report one problem when there were four, and how bad it is is what you are
deciding a rollback on.

Checks that [sign in](#logging-in) run first, and the rest wait for them.

`?tunnel=ci-4242` on the call runs every check through that
[tunnel](guide-tunnel.md) for this run only: how a CI job checks the app it has
just started on `localhost`, before it is deployed.

Deleting a suite leaves its checks alone. Tidying up a grouping is not the same
as asking to stop watching checkout.

### A check that paused itself still counts

After three failures in a row a check comes off its schedule. If it came out of
its suite as well, the third build would be red and the fourth one green, with
the bug still there. So a suite run goes on running it, and the build stays red:

```
✗ Checkout shows the total — 1 assertion(s) no longer hold: …; the check paused
  itself after 3 failures in a row. A run that passes resumes it, or resume it now …
```

**Fix the site and the next suite run goes green**, and puts the check back on
its schedule. You do not have to resume anything.

Resume it yourself when the page was fixed in a way that needs new steps. A
check that paused itself repeats the steps it has and does not work out new
ones, because a suite runs on every push and each attempt costs a language
model. Resuming gives it three fresh attempts.

A check **you** paused is different: you said to leave it out, so it stays out of
suite runs until you resume it. To take a check that paused itself out of the
build, pause it yourself: resume it and press **Pause**, or send
`{"enabled": false}` to [`PATCH /v1/checks/{checkId}`](api-reference.md#checks).

## Getting told

Add a destination under **Alerts** in the dashboard — an email address, a Slack
incoming webhook, or a Teams one. As many as you like, each switchable, each
with a **Send test** button so a mistyped URL is found now rather than at 3am.

**You are told when a check changes**, not on every failing run. Green to
broken says so once; broken back to green says so once. A check running every
fifteen minutes against a site that is down would otherwise send ninety-six
identical messages a day, and the second one has already taught you to filter
the rest.

**A check that found a way round a changed page asks once**, with a link to
answer, however many runs go by before you do.

A destination that fails delivery keeps its last error where you can see it: a
webhook that stopped working when someone rotated it is otherwise
indistinguishable from having no alerts at all.

## What it does not do yet

- **No branching.** A check is one linear journey. Something with a decision in
  it wants two checks.
- **No CAPTCHAs.** Same as everywhere else — we name the wall rather than
  pretending it isn't there, and the site has to
  [allowlist our egress IP](#letting-our-browsers-in).
