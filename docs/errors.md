# Errors

Search for the code or message you got.

## Should I try again?

| Status | Try again? | |
|---|---|---|
| 400, 409, 413, 415 | No | Something in the request is wrong. The answer says what |
| 401 | No | The key is missing, wrong or revoked |
| 403 | No | Your plan doesn't include this, or the account is suspended |
| 404 | No | We can't find that id in your organisation |
| 429 | Usually not | A plan limit. Only `concurrency limit reached for this org` clears by itself |
| 502, 504 | Yes | The browser failed, or the page was too slow |
| 503 | Yes | We are full. Wait as long as `Retry-After` says. Not for `llm_not_configured` |

Wait a little longer after each try, and stop after a few.
[An example](#a-retry-that-works) is below.

## What an error looks like

`api.runbrowser.dev` answers with JSON. `error` is always there. `message` or
`fields` may be:

```json
{ "error": "invalid_request", "fields": ["task: must not be blank"] }
```

`connect.runbrowser.dev` answers with **plain text**, except when your monthly
browser time is used up:

```json
{ "error": "monthly_quota_exceeded", "used_seconds": 3600, "limit_seconds": 3600 }
```

## Checks and suites

A check that fails is not an error. The call answers `200`, and the result is in
`status`. These are the real errors:

| Error | Why | What to do |
|---|---|---|
| `400 invalid_request` | A field is wrong or missing. `fields` names it | Fix it |
| `400 schedule_too_frequent` | Faster than your plan allows | Use the number in the message |
| `400 empty_suite` | The suite has nothing to run | Add a check, or resume one |
| `400 context_required` | `savesContext` without a `contextId` | Send both |
| `400 invalid_context` | That isn't a context id | Use the id from `POST /v1/contexts` |
| `400 invalid_base_url` | `baseUrl` is not just a site | Send `https://pr-123.example.com`, without a page |
| `400 invalid_tunnel` | Not a possible tunnel name | Use letters, digits, `.`, `-` and `_`, up to 64 |
| `403 not_in_plan` | The message names the plan you need | Move up, or leave it out |
| `404 not_found` | Not in your organisation | Check the id or name |
| `409 ambiguous_suite` | Two suites have that name | Rename one, or use the id |
| `409 context_has_a_saver` | Another check already signs in for this context | Leave out `savesContext` |
| `429 check_limit_reached` | All your plan's checks are in use | Pause or delete one, or move up |

## Messages on a run

Open the run to see its message.

| Message | Why | What to do |
|---|---|---|
| `the server answered HTTP 404` | The page is an error page | Fix the page. If it is meant, say so in the task |
| `a bot wall (…) blocked the check` | The site turned our browser away | [Let our address in](guide-checks.md#letting-our-browsers-in) |
| `we could not run this check, because of a problem on our side` | Our fault. Nothing was found wrong with your site | Nothing. In a build, run it again |
| `signed out: …` | The saved sign-in expired | Run the check that signs in, then resume this one if it paused |
| `the site is not the way this check says it must be` | On the first run, the page did not match your task | Fix the site or the task |
| `could not see everything this check is for` | On the first run, the site did not show what the task asks for. The message says what was missing | Fix the site, or reword the task. For an imported test case, write what the page shows and import again |
| `repeating them straight away did not come to the same` | The page said something else the second time | Name something that stays the same, like a price or a status |
| `this month's allowance of … runs is used up` | Free has no extra runs | Move up, or wait for the 1st. The check starts again by itself |
| `this month's overage ceiling of … is reached` | Your spending limit | Raise it, or move up. The check starts again by itself |
| `overage is switched off for this org` | Your spending limit is zero | The same |
| `… AI learnings is used up` | None left to work out the steps. Other checks keep running | Move up, raise the limit, or wait for the 1st |
| `it needed more AI work than one task may use` | The task is too long | Split it into shorter ones |
| `extra usage waits until an unpaid invoice is settled` | A card payment failed | Pay under **Plan & billing**. The check starts again by itself |
| `your organisation has reached its AI limit for this month` | A safety limit of ours | [Write to us](mailto:hi@runbrowser.dev) |
| `AI work is paused on our side until 00:00 UTC` | A safety stop of ours. Other checks keep running | Run it again tomorrow |

## Tunnels

| Message | What to do |
|---|---|
| `tunnel "…" is not connected` | Start the program, or read its log |
| `this agent does not allow …` | Add that host to `--allow` |
| `no such host from where the agent runs` | Run it where that name works |
| `connection refused` | Start the site, or check the port |
| `it opened the site through tunnel "…"` | A bot wall saw your machine. Let that machine in |
| `opening a site through a tunnel is on the Team plan and up` | Move up to Team |
| `the gateway did not accept the API key` | Use a working key |
| `this account already has 50 tunnel agents connected` | Stop some |

## Blocked, not broken

Screenshots and MCP can succeed and still show you a bot wall instead of the page.

- **Screenshots:** read `X-Runbrowser-Page-Status`. A 403 there is the site, not us.
- **MCP:** the answer names the wall, and `_meta.page.wall` has it for code.

A check does this for you. It fails and names the wall.

## Autopilot

| Error | What to do |
|---|---|
| `400 invalid_request` | Fix what `fields` names. `expect` takes up to 10 entries, each with a `key` |
| `404 not_found` | Check the run id |
| `429 quota_exceeded` | This month's runs are used. Move up, or wait for the 1st |
| `429 spend_ceiling_reached` | A few very long runs used the month's AI budget. Wait, or write to us |
| `503 llm_not_configured` | Trying again won't help. Write to us |

A run that starts and then fails answers `200` with `"status": "failed"`.

## Screenshots

| Error | Why | What to do |
|---|---|---|
| `400 url must be http(s)://...` | Not a web address, or a private one | Use a public address |
| `400 invalid json` or `invalid cookies` | A broken body, or over 1 MiB | Fix it |
| `400 selector "…" matched no element` | Nothing on the page matches | Fix the selector |
| `400 format must be png\|jpeg\|webp` | Another format | Use one of these |
| `400 proxies are no longer offered` | `proxy` or `country` in the address | Remove it |
| `504 page never reached …` | The page never finished loading | Raise `waitForTimeout`, up to 60000 |
| `504 … did not answer within …` | The site never answered | Try again, or raise `waitForTimeout` |
| `502 … could not be opened` | No page there. The reason is in brackets | Check the address |
| `502`, anything else | The browser failed | Try again |
| `429 monthly_quota_exceeded` | This month's browser hours are used | Move up, or wait for the 1st |
| `429 concurrency limit reached for this org` | Too many browsers at once, after waiting 20 seconds | Try again shortly |
| `503 the fleet is at capacity` | We are full | Try again in 30 seconds |
| `503 temporarily unable to start browsers` | A short problem of ours | Try again in 60 seconds |

## MCP server

| Error | What to do |
|---|---|
| `401 invalid or missing token` | Fix the key |
| `404 unknown or expired MCP session` | It was idle for 30 minutes. Send `initialize` again |
| `400 Mcp-Session-Id header required` | Send the id you got from `initialize` |
| `400 unsupported MCP-Protocol-Version` | Use `2025-06-18` or `2025-03-26` |
| `403 origin not allowed` | Don't call it from a web page |
| `405 this server does not offer an SSE stream` | Use POST |

A tool that fails answers `200` with `isError: true` and the reason, so the agent
can read it. A tool gets 120 seconds, and at most 120,000 characters come back.

## A retry that works

```ts tab=TypeScript
async function call(path: string, body: unknown, attempt = 0): Promise<any> {
  const res = await fetch(`https://api.runbrowser.dev${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.RUNBROWSER_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (res.ok) return res.json();

  const err = await res.json().catch(() => ({}));
  const temporary = [502, 503, 504].includes(res.status) && err.error !== 'llm_not_configured';
  if (!temporary || attempt >= 4) throw new Error(`${res.status} ${err.error} ${err.message ?? ''}`);

  const seconds = Number(res.headers.get('retry-after')) || 2 ** attempt / 2 + Math.random() / 4;
  await new Promise((r) => setTimeout(r, seconds * 1000));
  return call(path, body, attempt + 1);
}
```

```python tab=Python
import os, random, time, requests


def call(path, body, attempts=5):
    for attempt in range(attempts):
        res = requests.post(
            f"https://api.runbrowser.dev{path}",
            headers={"Authorization": f"Bearer {os.environ['RUNBROWSER_API_KEY']}"},
            json=body,
        )
        if res.ok:
            return res.json()

        err = res.json() if "json" in res.headers.get("content-type", "") else {}
        temporary = res.status_code in (502, 503, 504) and err.get("error") != "llm_not_configured"
        if not temporary or attempt == attempts - 1:
            raise RuntimeError(f"{res.status_code} {err.get('error')} {err.get('message', '')}")

        time.sleep(int(res.headers.get("retry-after", 0)) or 2**attempt / 2 + random.random() / 4)
```

## Not here?

Write to [hi@runbrowser.dev](mailto:hi@runbrowser.dev) with the error and the time,
and we will look it up.

Is traffic from our address bothering your site? Write to
[abuse@runbrowser.dev](mailto:abuse@runbrowser.dev) with the time and your log
lines. We can suspend the account behind it.
