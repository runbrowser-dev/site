# Plans and limits

You pay for runs. AI is only used to work a check out, and has its own allowance.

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
| Tunnel to private sites | — | — | ✓ | ✓ |
| People | 1 | 3 | 10 | unlimited |

**Enterprise** starts at €2,000 a month, with an SLA and a DPA. Write to
[sales@runbrowser.dev](mailto:sales@runbrowser.dev).

## How far do the runs go?

| One check, running | Runs a month |
|---|---|
| Every 15 minutes | about 2,900 |
| Hourly | about 730 |
| Daily | about 30 |

Allowances start again on the 1st, at 00:00 UTC.

## What counts

- **A run** is one check opening its pages once, whoever started it.
- **An AI learning** is used when a check's steps are worked out: the first time,
  and again after a page changed. Most take one, a very long one up to nine. A
  try that finds no way through counts too.
- **Not counted:** how long the browser stays open, and checks you paused.

## The other tools

Not needed for checks. Their runs and hours are counted apart.

| | Free | Starter | Team | Business |
|---|---|---|---|---|
| Autopilot runs a month | 3 | 20 | 50 | 250 |
| Browser hours a month, for MCP and screenshots | 1 | 200 | 1,200 | 6,500 |
| Browsers at once, check runs included | 3 | 5 | 12 | 32 |

## When you go over

**On a paid plan your checks keep running.** Extra use goes on a separate invoice
on the 1st:

| | |
|---|---|
| Extra run | €0.004 |
| Extra AI learning | €0.05 |

It can never cost more than your plan's price again, unless you raise that limit
under **Plan & billing → Limits & caps**. Set the limit to zero and checks pause
instead. Owners get an email at 80%.

**On Free, checks pause.** Plans bought through Azure Marketplace work the same way.

**They start again by themselves**, on their usual schedule: on the 1st, or within
five minutes of moving up or raising the limit.

**Out of AI learnings?** Paid plans buy extra ones, up to your limit. Without
them, checks that know their steps keep running, but new and changed ones fail
until you have learnings again.

## If you move down a plan

The smaller allowance counts at once, for the whole month. A check that needs
something the new plan lacks says so and pauses until you move up again. One with
a faster schedule runs as often as the new plan allows.

## People

Everybody shares the same checks. An **owner** can also invite people and manage
the plan. A **member** can do everything else, including answer "real bug, or
fine?". An invitation holds a seat for 7 days.
