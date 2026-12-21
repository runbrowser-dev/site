# Concepts

## Sessions

A session is one browser. It begins when you connect and ends when you
disconnect; the container is then destroyed, never reused. Chromium state
isn't safe to recycle between tenants, so every customer gets a browser
that has never seen anyone else's traffic.

We keep a few browsers pre-warmed, so a connect usually costs ~16ms rather
than the ~350ms a cold spawn takes. Pre-warmed browsers are rotated out
after 15 minutes so you never receive one that has been sitting idle for
hours.

## Browser-time billing

You're billed for the seconds a browser exists, not for the number of
sessions you open. Per-session duration is floored at 10 seconds.

This is deliberate and it's the main thing that differs from
session-count pricing. Under per-session billing, the cheapest thing you
can do is cram work into fewer, longer sessions — which is the opposite of
what makes a fleet efficient. Under browser-time, short focused sessions
are cheap, and the incentive points the same way our capacity does.

| Tier | Price | Concurrent | Browser hours/mo | Max session | /fetch | /search | /extract | Autopilot runs | Check runs |
|---|---|---|---|---|---|---|---|---|---|
| Free | €0 | 3 | 1 | 15 min | 1,000 | 100 | 25 | 3 | 1,000 |
| Starter | €49/mo | 5 | 200 | 60 min | 5,000 | 1,000 | 100 | 20 | 15,000 |
| Team | €249/mo | 12 | 1,200 | 180 min | 25,000 | 4,000 | 600 | 50 | 100,000 |
| Business | €799/mo | 32 | 6,500 | 360 min | 100,000 | 20,000 | 3,000 | 250 | 500,000 |

Every paid plan is self-serve — sign up and start. **Enterprise**, from €2,000 a
month, is a contract: custom allowances, an SLA and a DPA. Email
[sales@runbrowser.dev](mailto:sales@runbrowser.dev) and we will quote against
what you intend to run.

Browser time is metered **while the session runs**, not only when it ends, so
your usage and your remaining allowance reflect what you are burning right
now. A session that runs past your monthly allowance is stopped during the
session rather than after you disconnect.

**Check runs are the number that matters**, and plans are priced by them, not by
how many checks you have: a check is one test case, and a real suite has
hundreds. The allowance is a pool, spent however your schedules and CI spend it.

| | Free | Starter | Team | Business |
|---|---|---|---|---|
| Checks | 25 | 250 | unlimited | unlimited |
| Runs/mo | 1,000 | 15,000 | 100,000 | 500,000 |
| Re-derivations/mo | 25 | 200 | 1,000 | 5,000 |
| Runs at once | 1 | 3 | 10 | 30 |
| Fastest schedule | hourly | 15 min | 5 min | 5 min |
| Runs from CI | — | ✓ | ✓ | ✓ |
| Checks that start signed in | — | ✓ | ✓ | ✓ |
| Approve-the-fix in PRs | — | — | ✓ | ✓ |
| Tunnel to private sites | — | — | — | ✓ |
| People | 1 | 3 | 10 | unlimited |

Check runs and re-derivations, like every other allowance, reset at 00:00 UTC
on the 1st of the month, which is also when a paid plan bills. Keeping run history for longer on
bigger plans (7 days on Free, up to a year on Business) is coming; today every
plan keeps the same.

Runs are cheap to give because a run has no language model in it: it replays
steps that are already known, costing browser-seconds rather than tokens.

**Re-derivations are the exception, and they are capped.** When a site is
rebuilt under a check, working the journey out again runs a model — around a
hundred times the cost of the run it replaces. A normal suite never comes near
these numbers. Past the cap a drifting check reports the drift instead of
repairing itself.

[Autopilot](guide-autopilot.md) runs are counted monthly rather than daily.
A run is a considered thing you do a few of, not a chat you hold, and a daily
cap on a small number just means "not today" on the day you actually need it.

Session recording is Team and up, because every recorded session writes frames
to storage for the retention window and the two cheapest plans do not fund
that. Everything else — stealth, stable sessions, the live viewer, autopilot —
is on every plan including the free one.

> **Unlisted.** `/fetch`, `/search` and `/extract`, and their columns in the
> table above, apply only where the deployment runs with
> `RUNBROWSER_SURFACE=full`. See [unlisted endpoints](unlisted.md).

`/search` returns up to 3 results per query on Free, 10 on Starter, and 20 on
Team and Business. Search is the one primitive we buy rather than run — every
query is a purchase from an upstream provider — which is why its allowances
are smaller than `/fetch`, which runs on our own hardware and is priced
accordingly. Ask for more results than your tier allows and you get your
tier's maximum, not an error; the `X-RunBrowser-Max-Results` response header
tells you what that was.

`/extract` has its own allowance because it costs twice — browser-time to
render the page, plus LLM tokens to read it. The numbers are sized against
worst-case content (a full 200k-char page); typical pages are a fraction of
that, so real usage goes considerably further than the figure suggests.

Concurrency is a ceiling, not a reservation, and the fleet has a hard cap
underneath it — see [Concurrency and queueing](#concurrency-and-queueing)
for what that means when the box is busy.

## Concurrency and queueing

Two separate limits apply, and they mean different things.

**Your tier's concurrency** — Free 3, Starter 5, Team 12, Business 32 browsers,
two more than its runs at once — is your own ceiling. At it, new requests **wait** for a slot rather than
failing immediately: up to about 20 seconds, then a `429`. A burst of
parallel jobs against a small tier usually resolves itself in a second or
two, and that's a better experience than a wall of errors your retry
logic has to absorb.

If you're being queued regularly, that's a signal to move up a tier, and
it's visible to us in metrics before you complain.

**Fleet capacity** is the whole box, shared by everyone. Tier ceilings are
ceilings rather than reservations, so in principle the sum of what every
customer may use exceeds what the hardware runs. When that actually
happens you get a `503` with `Retry-After` after a short queue. It isn't
your fault and it isn't your limit — it's ours, and it's deliberately a
clean refusal: the alternative is spawning browsers past the box's memory
and killing live sessions that were well inside their limits.

Operationally the `503` is the signal to add capacity, and it's alarmed on
our side (`agentbrowser_fleet_rejections_total`) rather than left for you
to report.

## Stable sessions

> **Unlisted.** Answers `404` unless the deployment runs with `RUNBROWSER_SURFACE=full`. See [unlisted endpoints](unlisted.md).

Normally the browser dies when you disconnect. A stable session doesn't:

```ts
const res = await fetch(`https://connect.${domain}/v1/sessions`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ keepAlive: true, maxIdleSeconds: 600 }),
});
const { sessionId, connectUrl } = await res.json();

const browser = await chromium.connectOverCDP(connectUrl);
// ... log in, do work, disconnect ...
// later, from a different process:
const again = await chromium.connectOverCDP(connectUrl);
```

Everything survives: cookies, localStorage, in-memory SPA state, open
tabs, in-flight requests, scroll position. We park the container rather
than snapshotting state, which is why the coverage is total instead of
"cookies and localStorage".

**The meter runs while it's parked.** You're holding a browser; nobody
else can use it. Close it when you're done:

```ts
await fetch(`https://connect.${domain}/v1/sessions/${sessionId}/close`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${key}` },
});
```

Two ceilings apply, whichever comes first: idle timeout (default 10 min)
and total session duration (per tier, above).

Parked sessions **survive a gateway restart**, including a redeploy. The
browser container keeps running while the gateway is down and is adopted
back on startup, so a reattach afterwards returns the same browser with
its page state intact — not a fresh one.

The clocks keep running while we're down. A session whose idle timeout or
maximum duration elapses during a restart is expired, not resumable: a
redeploy doesn't quietly extend anything you're being billed for.

**What doesn't survive:** a restart of the *machine*. Containers die with
the host, so a reboot or host failure loses parked sessions. Reattaching
then returns "not found", and that's the case worth writing a retry for.

## Live viewer

> **Unlisted.** Minting a viewer link answers `404` unless the deployment runs with `RUNBROWSER_SURFACE=full`. See [unlisted endpoints](unlisted.md).

Watch a session in real time, or hand someone a link:

```ts
const res = await fetch(`https://connect.${domain}/v1/sessions/${id}/viewer-token`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ ttlSeconds: 3600 }),
});
const { webUrl } = await res.json();   // signed, expiring, no API key inside
```

The URL is HMAC-signed and expires (1h default, 24h max). Anyone holding
it can watch until then — no bearer token rides in the URL, so it's safe
to paste into a ticket. The page is built to be iframed: no chrome, no
controls, `?fit=cover|fill|contain` for sizing, `?debug=1` for a
diagnostic pill, and `postMessage` events to the parent frame.

Read-only in v1. Mouse and keyboard back through CDP is a v1.5 feature
waiting on someone asking for it.

## Session recording

> **Unlisted.** Answers `404` unless the deployment runs with `RUNBROWSER_SURFACE=full`. See [unlisted endpoints](unlisted.md).

The live viewer answers "what is it doing"; a recording answers "what did it
do" — for the run that failed at 3am with nobody watching.

Ask for it at session create:

```json
{ "keepAlive": true, "record": true }
```

or `?record=true` on a direct connect URL. The whole session is captured as
frames and kept for the retention window, and
[`GET /v1/sessions/{id}/recording`](api-reference.md#get-v1sessionsidrecording)
hands back a replay once the session has ended.

A very long session hits a capture size cap before it hits the end. When that
happens the recording is marked `truncated` and capture stops, rather than the
session being cut short — the run matters more than the record of it. Capture
also thins itself out as it approaches the cap, so what you get back is the
whole session at a lower frame rate rather than the first third at full rate
and then nothing.

Team and up, because every recorded session writes frames to storage for the
whole retention window — a real per-session cost the two cheapest plans do not
fund. A Free or Starter key asking for `record: true` gets a `403` at session
create rather than a session that quietly is not recorded.

## Device profile

More spoofing is not better, and we learned that the expensive way. An early
attempt at a fingerprint injector — hundreds of lines cycling dozens of
profiles — measured *worse* against real targets, not better: every extra
value we forced was one more thing that could disagree with the others, and
disagreement is exactly what a detector looks for.

So the philosophy inverted. What ships is a **coherent** device profile — one
consistent identity where every signal agrees with every other: user agent,
`navigator.platform`, the client-hint HTTP headers, the GPU string, the fonts,
and the Web Worker realms most setups forget. A browser that contradicts itself
is more conspicuous than a plain one, not less. The profile is seeded per
session, so no two customers share a fingerprint, and stable within a session,
because real hardware doesn't change between two reads a millisecond apart.

We run a weekly access-regression check against a panel of real,
bot-protected sites so we notice if that stops holding before a customer does.

The full picture — what's covered, and honestly what a coherent profile can't
do — is in [Device profiles](/docs/guide-device-profile). If a target still
blocks you, more JavaScript won't help: the site has to allowlist our egress
IP. A check that meets a bot wall names it in its failure.

## Regions

**One region: the EU.** Every browser, and every byte of session data, stays
inside the European Union.

We name the union rather than the datacentre on purpose. The jurisdiction is
the part you can rely on and the part your DPA and procurement questionnaire
actually ask about; the specific facility is an operational detail we may
change without telling you, and a promise at that granularity would be one we
could break by accident.

Adding a second region — US or otherwise — is a post-revenue decision, not a
roadmap promise. If you need multi-region today, we are the wrong choice and
you should say so early.
