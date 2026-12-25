# Checks

One sentence. It runs from your build or on a schedule, and you hear from it when
something breaks.

## Writing a good task

Say what to do, then what must be true:

> Go to status.example.com and confirm every service shows "Operational".

> Open the order at shop.example.com/orders/7, click Delete, cancel the confirmation, and confirm the order still shows "Paid".

| Too weak | Better |
|---|---|
| Open the basket page | Open the basket and confirm the total is €98.44 |
| Click the third button in the header | Open the sign-up page and confirm it asks for an email |

- **Say the value if you know it.** "Confirm the Pro plan costs €99" fails on the
  first run if the page says €89. Without a value, the check holds the page to
  what it says today.
- **Dialogs are answered OK**, unless your task says to cancel.
- **If a page should answer with an error, say so:** "and confirm it answers 404".
- **To change the task, make a new check.**

## What can happen

| Result | What it means | What to do |
|---|---|---|
| `passed` | Every step worked and everything still holds | Nothing |
| `failed` | The page says something else, or answered with an error | Fix your site |
| `healed`, shown as **changed** | A step stopped working, and we found another way | [Answer the question](#real-bug-or-fine) |
| `drifted` | A step stopped working, and we found no other way | Look at the page. If the task no longer fits it, make a new check |
| `error` | The check could not run. The message says why | Follow the message |

After three bad runs in a row a check **pauses itself**. A run that passes brings
it back, and so does **Resume**. Suites still run it, so your build stays red
until the site is fixed. If the fix changed the page, press **Resume** so it can
work out new steps. A check that *you* pause is left out of suites.

## Real bug, or fine?

When a step stops working but there is another way through, only you know
whether the change was meant. So we ask, and show you:

- the page before and after
- the old steps beside the new ones
- anything the check would stop looking at

| Your answer | What happens |
|---|---|
| **It's fine** | The check uses the new steps from now on |
| **It's a real bug** | The check fails until the old steps work again |
| No answer yet | Every run says `healed`, at no extra cost |

If the bug gets fixed but the page looks different, press **It's fixed, but looks
different now**. If the page goes back to how it was, the question disappears.

On Team and up, the build fails until you answer. Say it's fine, then run it
again. On Free and Starter the build passes, and the question is still asked. Only a signed-in person can answer, never an
API key: a build must not approve itself.

## What a check watches

The element, not the word. If a check reads "Operational" beside *Checkout*, it
keeps reading that exact row. Another row saying "Operational" can't hide the
problem. Open a check and look at **What it watches**.

Things that change by themselves, like a clock, are left out. If nothing is left
to watch, the run is an `error`, because a check that can't fail is no check.

## Slow pages and error pages

- **Slow is fine, up to a point.** We wait 10 seconds for something to appear and
  45 for a page to open. Slower than that counts as broken.
- **An error page fails**, even if it looks normal. That is any status of
  400 or more.
- **A bot wall is named**, with the address to let in.

## Letting our browsers in

All our browsers come from one IPv4 address. If a firewall or a bot wall stops a
check, allow that address there. It is in the failure message, under **Settings →
Endpoints**, and here:

```bash
curl https://api.runbrowser.dev/egress
```

Every customer's checks share this address, so allow it only where you need it.
If your site isn't on the internet at all, use [the tunnel](guide-tunnel.md).

## Suites

A suite is a group of checks with one schedule. Run it from a build and you get
one answer:

```
Checkout: 6 passed, 1 failed
  ✓ Basket accepts a product
  ✗ Checkout reaches the payment step
      expected "Pay by card", page says nothing
```

- The call waits until every check has run. One failure doesn't stop the rest.
- Checks that sign in go first.
- Deleting a suite keeps its checks.

Run one from [GitHub](guide-github-actions.md), [Azure DevOps](guide-azure-devops.md)
or [with one call](api-reference.md#post-v1suitessuiteidrun).

## Alerts

Under **Alerts**, add an email address, or a Slack or Teams webhook, and press
**Send test**. You are told once when a check breaks, once when it works again,
and once when a changed page needs your answer.

**One bad moment is not an alert.** When a check fails, we wait 15 seconds and run it
again. You only hear about it if it fails twice. If the trouble is ours, we try again
every few minutes and tell you if it lasts longer than half an hour.

## What it can't do

- **Decide between two paths.** Make two checks.
- **Solve a CAPTCHA.** Let our address in instead.
