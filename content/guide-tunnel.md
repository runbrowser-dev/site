# Private sites: the tunnel

A QA environment that only answers inside your network, an app a CI job has
just started on `localhost`, a staging host behind a VPN: our browsers cannot
reach any of them from the internet, and allowlisting
[our egress IP](guide-checks.md#letting-our-browsers-in) does not help when
nothing outside your network gets an answer.

`runbrowser-tunnel` is a small program you run on a machine that *can* open
the site. It connects out to RunBrowser and holds that connection. A check
that names the tunnel opens every page through it, so the site sees the
request come from that machine, as if a person there had opened it in a
browser. The browser still runs on RunBrowser; only its connections to the
site go through yours. Tunnels are on the Business plan: below it, the
program stops when it connects and says so.

```bash
curl -fsSL https://connect.runbrowser.dev/tunnel/agent/linux-amd64 -o runbrowser-tunnel
chmod +x runbrowser-tunnel
RUNBROWSER_API_KEY=ab_… ./runbrowser-tunnel --name staging --allow qa.internal,localhost:3000
# tunnel "staging" is up; checks that name it open qa.internal, localhost:3000 from here
```

Then give a check that name, in the portal under **Opens the site from**, or
through the API:

```json
{ "name": "Orders list", "task": "Open http://qa.internal/orders and …", "tunnel": "staging" }
```

## What reaches what

- **The agent connects out, and nothing connects in.** It needs one outgoing
  HTTPS connection to `connect.runbrowser.dev` (port 443). No port is opened on
  your side and no firewall rule changes.
- **Every page of the check goes through it**, the site's own and any other it
  loads (a font, an analytics script, a payment page). The address of each is
  looked up and opened by the agent, with your machine's DNS, so a name only
  your network knows works.
- **Only your organisation's checks use your tunnels.** A tunnel is known by
  your organisation and its name; another account's check naming `staging`
  gets its own `staging`, or none.
- **`--allow` limits what it opens.** Each entry is a host (`qa.internal`), a
  host and port (`localhost:3000`), every subdomain of one
  (`*.corp.example`, the domain itself not included), or a range of IP
  addresses (`10.20.0.0/16`) for pages opened by address. Anything else is
  refused, and the check says so. Without
  `--allow` it opens whatever that machine can reach, which is rarely what you
  want on a machine inside a company network.

## Running it

| Flag | Environment | |
|---|---|---|
| `--key` | `RUNBROWSER_API_KEY` | An API key of the organisation whose checks use it. Prefer the environment: arguments are visible to every process on the machine |
| `--name` | `RUNBROWSER_TUNNEL` | What checks call it. Letters, digits, `.`, `_` and `-`, up to 64. Defaults to the machine's name |
| `--allow` | | What it may open, comma separated; repeat the flag to add more |
| `--server` | `RUNBROWSER_CONNECT_URL` | Only for a self-hosted deployment. Defaults to `https://connect.runbrowser.dev` |
| `--ready-file` | | A file to write once it is connected, for a script that waits on it |
| `--verbose` | | Log every connection it opens |

It is one file with no dependencies, built for `linux-amd64`, `linux-arm64`,
`darwin-amd64`, `darwin-arm64` and `windows-amd64`; put the one you need at
the end of `https://connect.runbrowser.dev/tunnel/agent/`. It is not yet
signed, so macOS asks before opening one downloaded with a browser; `curl`
does not mark it.

If the connection drops it reconnects by itself, waiting a little longer each
time up to 30 seconds. A key RunBrowser no longer accepts stops it, with that
reason, rather than trying for ever.

Run it as a service where the site lives, so it is there for scheduled runs.
Several agents may run under one name, on two machines for instance; a check
uses the one that connected last, and the others take over when it goes.

`GET https://connect.runbrowser.dev/v1/tunnels` lists your organisation's
connected tunnels, with what each may open.

With `--allow`, the log may show a few refusals you did not cause, such as
`accounts.google.com:443` or `update.googleapis.com:443`. That is Chrome asking
Google about itself, not the check; we turn most of it off, and refusing the
rest changes nothing about the run.

## From a CI job

The [GitHub Action](guide-github-actions.md#before-it-is-deployed) starts an
agent in the job, runs the suite through it and stops it, with
`start-tunnel: true`. That is how a suite tests the app the job just started,
on `localhost`, before it is deployed anywhere.

In any other CI, it is the same three steps:

```bash
curl -fsSL https://connect.runbrowser.dev/tunnel/agent/linux-amd64 -o runbrowser-tunnel && chmod +x runbrowser-tunnel
./runbrowser-tunnel --name "ci-$BUILD_ID" --allow localhost:3000 --ready-file ready &
until [ -f ready ]; do sleep 0.2; done
curl -sS --fail-with-body -X POST "https://api.runbrowser.dev/v1/suites/$SUITE_ID/run?tunnel=ci-$BUILD_ID" \
  -H "Authorization: Bearer $RUNBROWSER_API_KEY" | jq -e '.run.total > 0 and .run.failed == 0'
```

`?tunnel=` on a run sends every check of that run through the named tunnel,
whatever tunnel each check names itself; the checks keep their own for the
next run. Give each job a name of its own, so two jobs at once do not use each
other's agent.

## When it is not there

A check whose tunnel is not connected does not open a browser at all. The run
is an `error`, not a failure, since nothing is known about the site, and it
says what to do:

> tunnel "staging" is not connected: start runbrowser-tunnel --name staging
> where the site can be reached

A page the agent could not open fails the step with the agent's reason: a
host its `--allow` does not include, a name its DNS does not know, a port
nothing listens on.

## With MCP

An agent working through [MCP](mcp.md) names a tunnel when it connects:
`https://connect.runbrowser.dev/mcp?tunnel=staging`. Every page of that
connection opens through it, and private addresses (`localhost`, `10.…`,
`*.internal`), which are refused otherwise, are allowed.

## Bot walls

A site behind a bot wall sees the machine running the agent, not us, so
allowlisting [our egress IP](guide-checks.md#letting-our-browsers-in) does
nothing for a check that goes through a tunnel. A check the wall stops says so
and names the tunnel; let that machine's address in instead.
