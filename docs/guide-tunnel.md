# Private sites

Check a site that only opens inside your network, or on `localhost`.

You run a small program, `runbrowser-tunnel`, on a machine that can open the
site. It calls out to us, so you open no port and change no firewall rule. This
needs the [Business plan](plans.md).

## Set it up

```bash
curl -fsSL https://connect.runbrowser.dev/tunnel/agent/linux-amd64 -o runbrowser-tunnel
chmod +x runbrowser-tunnel
RUNBROWSER_API_KEY=ab_… ./runbrowser-tunnel --name staging --allow qa.internal
```

Then make a new check and type `staging` under **Opens the site from**. For a check
you already have, use the [API](api-reference.md#patch-v1checkscheckid).

Also for `linux-arm64`, `darwin-amd64`, `darwin-arm64` and `windows-amd64`. The
program isn't signed yet, so macOS may ask before opening it.

## What it can reach

**Always set `--allow`.** Without it, a check can open anything that machine can.

| `--allow` | Opens |
|---|---|
| `qa.internal` | One host |
| `localhost:3000` | One port |
| `*.corp.example` | Every subdomain |
| `10.20.0.0/16` | A range, for pages opened by IP address. Names need their own entry |

Separate several with commas. Only your organisation's checks can use your
tunnel. All of a check's pages go through it, fonts and scripts included.

## In a build

The [GitHub Action](guide-github-actions.md#test-the-app-before-it-is-deployed)
does this for you. Anywhere else:

```bash
./runbrowser-tunnel --name "ci-$BUILD_ID" --allow localhost:3000 --ready-file ready &
until [ -f ready ]; do sleep 0.2; done
curl -sS --fail-with-body -X POST \
  "https://api.runbrowser.dev/v1/suites/run?name=Checkout&tunnel=ci-$BUILD_ID" \
  -H "Authorization: Bearer $RUNBROWSER_API_KEY" \
  | jq -e '.run.total > 0 and .run.failed == 0'
```

`tunnel=` applies to that run only. Give each job its own name.

## When something is wrong

- **"tunnel is not connected":** the program isn't running. The check is an
  `error`, not a failure.
- **"does not allow":** add that host to `--allow`.
- **"no such host" or "connection refused":** that machine can't open the site
  either.
- **A bot wall:** it saw your machine, not us. Let that machine's address in.
- **Refused Google addresses in the log** are Chrome's own. Ignore them.

It reconnects by itself, and stops if its key no longer works. Run two under one name
and the newest is used. If it stops, the other takes over.

## All settings

| Flag | |
|---|---|
| `--name` | What checks call it. Default: the machine's name |
| `--allow` | What it may open |
| `--key` | Your API key. Better in `RUNBROWSER_API_KEY`, where other programs can't see it |
| `--ready-file` | A file it writes once connected |
| `--verbose` | Logs every connection |
