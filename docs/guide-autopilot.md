# Autopilot

Give a browser one task and get an answer, with proof of where it came from.

Open **Autopilot** in the [dashboard](https://app.runbrowser.dev/dashboard), write
the task, and watch it work.

> Go to news.ycombinator.com and give me the title and points of the top story.

> Work through the signup form on staging.example.com and tell me which step fails.

Name the site and what you want. "Find me a cheap laptop" is slow, because it
has to guess where to look.

## What you get

- **The answer**, in words.
- **The facts**, in a table. What it could not find stays empty.
- **The proof.** Open a fact to see the page, the text and the time.

A fact marked `unverified` was not read from a page. Don't rely on it.

## Ask it every day instead

When a task works, make it a [check](guide-checks.md). Autopilot uses AI on every
run. A check uses it once.

## Limits

- **Your plan has a number of runs a month**, from 3 on Free. See
  [plans](plans.md#the-other-tools).
- **It starts signed out**, and can't pass a second factor.
- **It stops at a CAPTCHA** and says so.
- **Long tasks run out of steps.** Split a twelve-step checkout in two.
- **It reads facts, not opinions.** Ask for the price, not "the best option".

To call it from code, see the [API reference](api-reference.md#autopilot).
