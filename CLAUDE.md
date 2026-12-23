# Brainstorm Studio

Tell it your idea and it tells you where that idea works. It reads what people have written about
the market, finds the gap nobody has closed, and says whether your angle is aimed at it. Every claim
traces to a real, clickable URL, and it will say plainly when the idea as stated does not work.

Read these when the task needs them:

- `docs/design.md`: the full design, and why it is shaped this way. Read before changing architecture.
- `docs/lessons.md`: bugs found on real data, and what each one taught.
- `docs/workspace-setup.md`: running the saved workspace and research worker locally.

**What matters most**

- **The rules decide the verdict, never the model.** Depth there beats more features.
- **A confident wrong `DON'T BUILD IT` is the worst outcome in the product**, ahead of a missed
  insight.

---

## Commit format

Subject line ≤72 chars, imperative mood, no trailing period.

**`fix:` — bug fix**
```
fix(<scope>): <what was broken>

## Problem
<What broke, observably. 1-3 sentences.>

## Root cause
<Why it broke. Name the file/function.>

## Solution
<What this commit changes.>
```

**`feat:` — new capability**
```
feat(<scope>): <what it adds>

## What it does
<From the user's perspective. 1-3 sentences.>

## Why we built it
<The motivation.>
```

**`refactor:`** — `## What changed` / `## Why`.
**`test:` / `chore:` / `docs:`** — subject line alone is fine.

**Scopes**: `shared`, `rubric`, `evals`, `sources`, `engine`, `cli`, `web`, `scripts`, `docs`,
`ci`, `deps`.

**Rubric changes cite the case that forced them.** When a threshold or rule moves, the eval case
that exposed it is the most useful fact in the message — write "Dropbox 2007 was returning
DON'T BUILD IT", not "tuned the feasibility floor".

---

## Architecture invariants

These are settled decisions. Breaking one is a bug, not a refactor. If one looks wrong, say so and
stop — do not route around it.

1. **The rubric decides the verdict. The LLM never does.**
   `packages/rubric` is pure: no network, no model, no randomness, no I/O. Same evidence in, same
   verdict out, every time.

2. **The model may classify and quote. Only the rubric may count.**
   The model may emit an `Evidence` row with a URL, or pick from a closed enum (`cause_of_death`,
   `market_shape`, `complaint` vs `praise`). It may never emit a number that reaches a verdict.
   Any "let the model score this 0-3" is a violation.

3. **`packages/rubric` imports only `packages/shared`.** Never `sources`, never `engine`. That one
   constraint is what keeps it testable. Dependency direction across the repo is strictly one-way:
   `shared ← rubric`, `shared ← sources`, `{shared, rubric, sources} ← engine`, `engine ← {cli, web}`.

4. **No citation, no claim.** Any rendered sentence without a resolvable `evidence.id` is dropped
   silently before render — not flagged, not warned. The user should never see an uncited claim.

5. **Contentment is observed, never inferred from silence.** A low complaint count means
   `GO FIND OUT`. `DON'T BUILD IT` requires positively observed `praise` evidence. Without this,
   the harshest verdict is indistinguishable from our own retrieval failure.

6. **Degradation never throws.** A source that fails, is rate-limited, is missing a key, or
   **times out** drops from the run and lowers confidence. It never crashes the run. This is why
   adding an adapter is safe.

7. **Never silently wrong.** A cache hit states which market it matched and offers a way to reject
   it. The system is allowed to be wrong; it is not allowed to hide it.

8. **Every answer ends somewhere you can go, and says how sure it is.** Every verdict except
   `GO FIND OUT` carries a `Redirect`. It is computed by `packages/rubric`, never written by a
   model, and it cites evidence at **every** strength -- `strong`, `thin` and `speculative` alike.
   Strength grades confidence in the *inference*, never whether a source exists. A redirect with no
   citation would undo the citation pass, the verbatim-quote check and the rubric's purity in one
   field.

---

## Working rules

1. **Verify, don't assert.** Read the actual file, run the actual command, check the actual version.
   Do not build on a belief.
2. **Never commit red.** `pnpm test` and `pnpm typecheck` both pass before every commit. No
   exceptions.
3. **Reuse before writing.** Check `packages/shared` before building something that probably already
   exists.
4. **Report honestly.** If tests fail, show the output. If something was skipped, say so. If a
   claim was wrong, correct it in one line and move on. Never call unfinished work done.
5. **Dependencies are a cost.** Adding one needs a reason beyond convenience.
6. **Every bug fixed on real data gets a regression test and an entry in `docs/lessons.md`**, naming
   what exposed it.

## The gate — before every commit

```bash
pnpm test         # all green
pnpm typecheck    # tsc -b, covers packages AND apps/web
```

Additionally, **if anything in `packages/rubric` changed**:

```bash
pnpm evals        # the ~15 historical cases must pass
```

The eval harness is the only thing that calibrates `MIN_EVIDENCE`, `MIN_PRAISE` and
`FEASIBILITY_FLOOR`. A rubric change that moves a threshold without re-running it is unfinished.

**Two assertions must never collapse into one answer:**
a thin-gather fixture returns `GO FIND OUT`; a high-praise fixture returns `DON'T BUILD IT`. Same
low complaint count, different verdicts. If they ever agree, invariant 5 has silently reverted.

Airbnb 2008, Dropbox 2007 and Slack 2013 must never come back `DONT_BUILD_IT`.

**Every case that reaches a verdict must point somewhere.** If a market can be judged and the tool
has nothing to suggest, the product's promise is broken for that market -- and the honest fix is a
redirect labelled thin, never a missing one.

## Stack

pnpm + TypeScript monorepo: `tsx`, `vitest`,
`tsc -b --pretty`, pnpm workspaces, ES2023, `strict` + `noUncheckedIndexedAccess`.

```
apps/web          Next.js — input, streaming trace, verdict card, /v/[id]
packages/engine   interview → canonicalize → gather → extract → judge
packages/sources  SourceAdapter registry — v1: hn, github
packages/rubric   4 signals → verdict. Pure, deterministic, fully tested.
packages/shared   zod schemas + shared types
packages/cli      validate "<idea>", seed <market>
```

Workspace storage: local Docker MySQL 8.4 in `brainstorm-studio-local-db`, bound
to 127.0.0.1:55307 with persistent volume `brainstorm-studio-local-data`.
Do not provision cloud storage until deployment is requested. The website remains local; future deployment can use Vercel Fluid Compute
(300s function cap). Full workspace research starts at 20 Tavily credits and can
expand in steps of 20 to 100 when it makes progress. Its 180 seconds include a
20-second final reporting reserve; focused runs retain 5 credits / 60 seconds.
The standalone source client/CLI defaults to 20 credits. The original source
flow keeps its ~40s deadline. Without Fluid Compute, Hobby's 60s cap cannot
support the new research budget.
