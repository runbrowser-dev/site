# How it works

AI works out the steps once. After that, a browser just repeats them.

1. **You write a task.** One sentence: what to do, and what must be true.
2. **AI finds the steps.** It drives a real Chrome through the task, then repeats
   the steps straight away. Only what reads the same both times is kept.
3. **Every later run repeats them.** No AI, so a run is quick, cheap, and never
   guesses.
4. **When your site changes, you are asked.** See below.

## Two kinds of change

| | What we do |
|---|---|
| **A step can't be done.** The button moved, for example | Look for another way, then ask you: real bug, or fine? |
| **The page says something else.** The total is wrong, for example | Fail, and change nothing |

A check never talks itself into a wrong value. That is the whole point of having
one. More in [real bug, or fine?](guide-checks.md#real-bug-or-fine)

## The words we use

| | |
|---|---|
| **Check** | A task, run from a build or on a schedule |
| **Run** | One check opening its pages once |
| **AI learning** | AI working out a check's steps: the first time, or after a page changed |
| **Suite** | Checks that run together, from a build or on a schedule |
| **Saved sign-in** | One check logs in, so [the others start logged in](guide-sign-in.md) |
| **Tunnel** | A small program that lets us open [sites only your network reaches](guide-tunnel.md) |

## Where it runs

Our browsers run in the European Union, and pictures and results are kept there.
While AI works out the steps, what the page says also goes to our AI provider,
which may be outside the EU.

Each run gets a new Chrome that nobody used before, and it is destroyed
afterwards. All of them come from [one fixed address](guide-checks.md#letting-our-browsers-in),
so you can let them through a firewall.
