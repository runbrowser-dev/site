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
runs are measured in tens — a replay costs browser-seconds, not tokens.

## What can happen

| Status | What happened | What we do |
|---|---|---|
| `passed` | Every step ran, every assertion held | Nothing |
| `failed` | Every step ran, and an assertion no longer holds. Or the site [answered with an error](#an-error-page-is-a-failure) | **Tell you.** The check is left exactly as it is |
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
stops spending your allowance on it. Resume it and the counter resets. A run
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
  *"a bot wall (Cloudflare) blocked the check: allowlist our egress IP"*. We
  don't solve walls or route around them, so the way past is for the site to let
  us in.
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

**The pictures need artifact storage.** It is off unless
`EXTRACT_ARTIFACTS_RETENTION_DAYS` is set (see the operator guide,
`docs/deploy.md`). Without
it you are still asked, with the steps but no pictures. A passing check is
photographed once a day so there is a "before" to show, and pictures are deleted
after the same number of days as every other artifact.

## Writing a good task

The task is doing two jobs: it says what to do, and it says what "worked"
means. It is also what a heal re-derives *from* — so write the intent, not the
steps.

**Good:**

> Go to status.example.com and confirm every service shows "Operational".

> Sign in at app.example.com with the credentials in the staging context, open
> Billing, and confirm the plan shows "Pro" and a next invoice date.

**Bad:**

> Click the third button in the header.

The second one describes *our* implementation rather than your intent, so when
the header changes there is nothing left to re-derive from.

Name the thing that must be true. "Confirm the total is €98.44" gives the check
something to assert; "check the basket page" does not, and a check with no
assertions can only ever detect a page that fails to load.

## What it ends up watching

You do not have to state an expected value. The first run reads the page, and
whatever it finds and can **verify against the page** becomes what the check
watches from then on.

So a task like *"open the status page and confirm every service reads
Operational"* pins the words that were actually there — `All Systems
Operational` — and every run after that re-checks them. Ask for a price and it
pins the price. This is a regression check: the question is not "is this value
correct" but "does the page still say what it said when this passed".

Two consequences worth knowing.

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

For exact control, the API takes an explicit checklist — see `expect` on
[`POST /v1/agents/runs`](api-reference.md#post-v1agentsruns). A stated
expectation always wins over a pinned one.

## Logging in

A check starts signed out. Starting it from a saved sign-in is not built yet:
a check cannot take a [browser context](api-reference.md#browser-contexts).

Until it is, the task can sign in itself: *"Sign in as qa@shop.example with
password …, then open the basket and check the total is shown."* Use an account
made for testing. The task is stored as written, and it is sent to the model
when the steps are worked out.

## Scheduling

`intervalMinutes` is floored at 5, on a check or a suite. Below that a run has
not finished before the next is due, and it spends its whole allowance
overlapping with itself.

A check in a suite takes the suite's cadence; changing the suite's moves every
member with it. Otherwise the number on the group would be a promise some of
its checks did not keep.

Runs are claimed before they start, so a slow run never gets a second copy
started underneath it, and a redeploy mid-run costs you that run rather than the
schedule — the next tick picks it up from the database.

## Limits

| | Free | Hobby | Pro | Scale |
|---|---|---|---|---|
| Checks | 1 | 5 | 20 | 75 |
| Runs/mo | 750 | 4,000 | 15,000 | 55,000 |
| Re-derivations/mo | 10 | 60 | 400 | 2,000 |

Runs are sized so every check your tier allows can run **hourly** — 730 a month
each — and the allowance is a pool, so five checks every fifteen minutes costs
the same as twenty hourly ones.

**Re-derivations are capped separately** because they are the only expensive
part. A run replays steps that are already known; re-deriving runs a language
model, which is around a hundred times the price. A real suite never meets
these numbers. Past the cap, a drifting check reports the drift and keeps its
existing steps rather than paying to work them out again — which is also the
honest answer, because something re-deriving that often is being rebuilt faster
than any check can track it.

## Going over

**Your checks do not stop when the allowance runs out.** Monitoring that goes
quiet when you grow goes quiet exactly when you need it, so on a paid plan the
allowance is where billing starts, not where the product stops:

| | |
|---|---|
| Extra check run | €0.01 |
| Extra re-derivation | €0.05 |

Both are deliberately more than the plan works out at per run — moving up a
tier is always cheaper than paying overage on the one below it. Re-derivations
cost more because they cost *us* more in kind: a run replays steps that are
already known, a re-derivation runs a language model.

**There is a ceiling, and it defaults to your own plan price.** Overage cannot
more than double your bill unless you deliberately raise it. Set it to zero and
overage is refused entirely — your checks pause at the allowance and the bill
is fixed to the cent, which is the right answer if you need to predict it. A
suite run fails while they are paused, because nothing was checked.

`GET /v1/checks/usage` shows where you are:

```json
{ "plan": "Pro", "runsUsed": 15500, "runsIncluded": 15000,
  "healsUsed": 410, "healsIncluded": 400,
  "overageMicros": 5500000, "overageCapMicros": 99000000, "overageBilled": true }
```

Amounts are micro-EUR — €5.50 of overage against a €99.00 ceiling. Cents cannot
represent a €0.01 charge without rounding a real one to nothing.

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

Then you can run the whole group at once and get a single result. Only `passed`
counts as passed: a page that changed and that nobody has approved fails the run,
and so does a check that left no result.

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

That is the call a deploy pipeline makes. It is **synchronous** — a step that
returns immediately and passes is a step that can never fail, which is worse
than not having it — so expect it to take as long as the slowest few checks in
the suite. Every check runs even after one fails: stopping at the first would
report one problem when there were four, and how bad it is is what you are
deciding a rollback on.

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
  pretending it isn't there, and the site has to allowlist our egress IP.
