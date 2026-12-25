# Quickstart

Write one sentence, and a real browser checks it before every release.

## 1. Create a check

Sign in at [app.runbrowser.dev](https://app.runbrowser.dev), open **Checks** and
press **New check**. Say what to do, and what must be true at the end:

> Go to shop.example.com, add the first product to the basket, go to checkout, and confirm the page shows a total and a card payment option.

The part after "confirm" matters most. It is what can fail.

## 2. Read the first run

It starts within a minute. AI works out the steps, so this run is the slow one.
Every later run repeats the steps without AI.

| Result | |
|---|---|
| `passed` | All good |
| `failed` | The page says something else, or answered with an error |
| `healed`, shown as **changed** | The page changed and we found another way. [You decide](guide-checks.md#real-bug-or-fine) if that is fine |

There are [two more](guide-checks.md#what-can-happen), and they are rare.

## 3. Run it after every deploy

Builds run a **suite**, which is a group of checks. On the **Checks** page, name
one, press **+ Suite**, and choose it in your check's row. Then add it to your
build:

- [GitHub Actions](guide-github-actions.md)
- [Azure DevOps](guide-azure-devops.md)
- Anything else, with one call:

```bash
curl -sS --fail-with-body -X POST \
  "https://api.runbrowser.dev/v1/suites/run?name=Checkout" \
  -H "Authorization: Bearer $RUNBROWSER_API_KEY" \
  | jq -e '.run.total > 0 and .run.failed == 0'
```

Make the key under **API keys** and keep it in a secret: it is shown once. Runs
from a build need the [Starter plan](plans.md).

## Prefer the API?

```bash
curl -X POST https://api.runbrowser.dev/v1/checks \
  -H "Authorization: Bearer $RUNBROWSER_API_KEY" \
  -H 'Content-Type: application/json' \
  -d '{
    "name": "Checkout reaches payment",
    "task": "Go to shop.example.com, add the first product to the basket, go to checkout, and confirm the page shows a total.",
    "intervalMinutes": 60
  }'
```

The rest is in the [API reference](api-reference.md#checks).
