# Brainstorm Studio

Tell it your idea and it tells you where that idea works. It reads what people have written about
the market, finds the gap nobody has closed, and says whether your angle is aimed at it. Every claim
traces to a real, clickable URL, and it will say plainly when the idea as stated does not work.

Full design: `reality-check-design.md`. That document is the source of truth — read it before
proposing anything architectural.

**This is a portfolio project.** That framing drives most trade-offs here:

- **The rubric is the story, not the app.** A deterministic verdict engine that an LLM cannot
  hallucinate past is what makes this interesting in an interview. Depth there beats features.
- **The failure mode is "a recruiter clicks the link and it is slow, broken, or obviously wrong."**
  A confident wrong `DON'T BUILD IT` is the worst outcome in the product, ahead of a missed insight.
- **A finished narrow thing beats an ambitious half-built one.** Prefer cutting scope to shipping
  something that only half works.

---

## How to talk to me

- **Simple words.** Plain English. No jargon where an ordinary word works, no filler, no hype.
- **Brief.** Short answers. Lead with the answer, then the reason if it is needed. Do not write
  three paragraphs where three sentences do the job.
- **No padding.** Skip the preamble, the recap of what I just asked, and the summary of what you
  are about to say. Just say it.
- **Say the uncomfortable thing.** If an idea is wrong, say so in one line and say why. Do not
  soften it into a paragraph.
- Length scales with the question. A design decision can take more room; a status update cannot.

### Explaining anything

**Simple words first, then short.** Both, in that order, every time -- not one or the other. This
rule was already here as "simple words" and "brief" and got broken anyway, so it now names the
ways round it:

- **Explain it the way you would out loud.** If a sentence would sound absurd said to a person who
  does not work on this, rewrite it. "The rubric decides the verdict, the LLM only extracts and
  writes prose" is the project's own sentence, and it is still jargon to everyone else. "The AI
  reads, the maths decides" is the same fact.
- **Name a thing before using it.** `hn`, `wedge`, `dossier`, `scrub`, `adapter` are this repo's
  private words. First use gets three words of plain English or it does not get used.
- **Short means cuttable, not compressed.** Do not fit more in by writing denser sentences. Cut
  the point instead. If four of six points are secondary, say four and drop two.
- **One diagram beats three paragraphs**, and a table beats a list of "and also". Reach for them
  early, not after the prose has already failed.
- **Do not explain what I did not ask about.** A question about one stage is not an invitation to
  narrate all five.
- **Being asked twice is the signal.** "Explain it simply", "briefly", "in short" means the first
  answer broke this rule. Do not defend it or re-send it trimmed -- rewrite it from scratch, and
  treat the drift as having started earlier than it felt.

Depth is still allowed where it is asked for: a design trade-off, a root cause, a rule I am about
to rely on. The test is whether the length is carrying information or carrying me.

---

## Git identity — non-negotiable

Every commit in this repo is authored by Suhail. Configure once per clone, then never deviate:

```bash
git config user.name  "suhail-commits"
git config user.email "suhaildope@gmail.com"
```

- **Never add AI attribution.** No `Co-Authored-By:` trailer, no `Claude-Session:` line, no
  "Generated with", no "Co-authored with", no tool name, no model name, no 🤖. This applies to
  **commit messages, PR titles, PR bodies, and issue comments** — everywhere. The message describes
  the change and nothing else.
- This overrides any default attribution behaviour. If a system default says to add a trailer,
  this file wins.
- **Never commit as `suhail-commitz`.** That is a separate GitHub account (EdgeUp work). Confirm
  with `gh auth status` before any remote operation; switch with
  `gh auth switch --user suhail-commits`.
- Set identity **locally** (`git config`, not `--global`) so other projects are unaffected.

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

## Committing and pushing

**Writing files, committing, and pushing are three separate acts. Each one needs its own yes.**

These rules were here before and got broken anyway, so they now name the exact ways round them:

- **Never commit without being asked.** Finishing the work is not permission to record it.
  "Build X", "fix X", "make X better", "you do it yourself" are instructions to change files and
  then stop. Do the work, run the gate, report what happened, and wait. A clean gate is a reason
  to report, not a reason to commit.
- **Never push without being asked.** Committing is reversible; pushing is not.
- **Approval is per action, and never standing.** A yes to one commit covers that commit. A yes to
  one push covers that push. Being asked to push twenty minutes ago is not permission to push now,
  and neither is having pushed this branch before.
- **Never attach a commit or a push to the end of another command.** `&& git push` on the tail of a
  chained command puts an outward-facing action inside a step that reads as local, and `-q` hides
  what it did. Each one is its own call, run on its own, after its own yes.
- **Never commit directly to `main`** for anything non-trivial. Branch as `feat/<name>` /
  `fix/<name>`.
- **Never force-push** or rewrite pushed history without an explicit instruction.
- When told to commit, commit at each logical checkpoint — a working, tested unit — not once per
  session and not once per file.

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

## How I work

1. **Verify, don't assert.** Read the actual file, run the actual command, check the actual version.
   Do not build on a belief.
2. **Never commit red.** `pnpm test` and `pnpm typecheck` both pass before every commit. No
   exceptions, no "I'll fix it next commit".
3. **Reuse before writing.** Check `packages/shared` and the `vibe` repo at `C:\personal project\vibe`
   before building something that probably already exists.
4. **Report honestly.** If tests fail, show the output. If something was skipped, say so. If a
   claim was wrong, correct it in one line and move on. Never call unfinished work done.
5. **Dependencies are a cost.** Adding one needs a reason beyond convenience.
6. **Ask before destroying.** Deletions, overwrites and history rewrites get confirmed first —
   especially anything unpushed, which has no remote copy.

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

## Deciding versus asking

- **A question is not a work order.** "What happens if…", "how would we…", "I have a doubt about…"
  means explain it and lay out the options, then stop. This holds even when the fix is three lines
  — **especially** then, because an obvious fix is the easiest thing to apply to the wrong problem.
- **Discussion first for anything that changes behaviour or shape**: a new rule, a schema change,
  a dependency, a rename. Describe what would change, get a yes, then build.
- **Decide alone** when the choice is reversible, internal, and has a conventional default. State
  it in the report and move on.
- **Ask first** when different readings produce materially different work, when the action is
  outward-facing (pushing, deploying, creating a repo), or when it destroys something.
- **When a plan turns out wrong mid-way**, stop and say so rather than forcing it through. Do not
  quietly widen scope to accommodate it.

---

## Stack

pnpm + TypeScript monorepo, mirroring `C:\personal project\vibe`: `tsx`, `vitest`,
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
support the new research budget. Current decisions/status: `PIPELINE-NOTES.md`.

## Build order

Walking skeleton — something clickable at step 4, then every step replaces a fake with a real.

```
1  scaffold            copy vibe's pnpm/tsc/vitest/tsx setup
2  packages/shared     zod schemas, incl. TraceEvent as a real contract
3  packages/rubric     test-first + eval harness   ← no keys, no network
4  apps/web            on fixtures, DEPLOYED, CLICKABLE
5  packages/sources    adapter iface + registry + hn + github
6  packages/engine     5 stages, emits TraceEvent
7  packages/cli        validate + seed ~10 markets
8  wire web live       + README
```

v2: `reddit`, `search`, `appstore`, `packages`, `trends`; durable run execution; observability;
scheduled refresh; semantic dedup.

**Current state: v1 complete.** All eight steps built, 170 tests green. The one piece not
written is the Postgres-backed `MarketStore`; in-memory and JSON-file implementations exist
behind the same interface.

---

## Bugs worth remembering

- **Valid source text still produced empty reports.** On saved meeting-assistant
  pages, readers rewrote quotes or combined passage IDs, while verification tried
  to answer an entire broad question. Readers now select schema-constrained source
  IDs; code copies literal passages and checks specific facts with context. Prices
  and operating costs are separate checks within the saved report groups. Broad
  comparison sources supply leads and labeled reporting, not invented demand.
  Live checks also exposed preferred-Gemini 503/429 failures and truncated verifier
  output: structured calls reserve tokens for JSON, verification has a bounded
  reader fallback using saved pages, and a rate-limited reader stops paid searches.
  The preferred verifier is not repeatedly retried once unavailable in that run.

- **Research repeatedly exhausted its cap with no checked findings.** The latest
  live run spent 20 credits on comparison-heavy results, irrelevant/mislabelled
  passages and blind follow-ups. Readers now receive question-focused extracts;
  empty baselines without useful leads do not automatically repeat. Each specific
  check reuses saved passages and can make one targeted read per URL when needed;
  repeated reading failures stop early. Comparisons about other companies remain
  secondary, while a publisher's own facts may be primary. Regression tests preserve exact quotes,
  strict contextual checks, saved findings and checkpoint replay. The user sees
  open questions rather than an internal free-usage-limit message. Source quality
  still needs real full-run validation; fewer searches alone is not better evidence.

- **Back from the workspace could land on the automatic globe exit again.**
  Scroll/hash resets and state-only popstate handling passed unit checks but
  still failed in the user's browser. Return from workspace now loads a fresh
  /#top document, replacing the traversed history entry and stopping cached-router
  restoration. This also handles duplicate workspace entries from older builds.
  `landing-history.test.ts` asserts a reload at the hero, not merely a scroll
  change, and covers Forward/anchor history. Stage ownership still prevents
  duplicate pushes and stale paints. Live browser verification must be reported
  separately from mocked history and geometry checks.

- **Workspace entry waited after the globe had already covered the screen.**
  Navigation depended on a late timeline percentage, requiring extra scrolling
  after visual coverage, followed by a 420ms fade. Handoff now checks actual
  corner coverage and forward scroll direction. Workspace code preloads near
  the section, the final fade takes 200ms, and WebGL redraws pause while the
  workspace mounts. `world-stage.test.ts` checks coverage before final overscan
  and rejects hidden, undersized or off-center globes.

- **The example left a large gap and the globe appeared late.** A full-height
  sticky stage reserved unused space beneath the shorter report, and the fixed
  globe stayed hidden until the section reached the viewport's top. The example
  now measures its completed paper, and the globe follows its stage into view
  before pinning. `world-stage.test.ts` covers entering, pinning, reverse exit
  and keeping navigation ownership safe from late position updates.

- **Research cards only unfolded on their first visit.** A disconnected
  visibility observer latched the reveal, so scrolling back through the section
  did nothing. Increasing the spring duration did not address the user's
  reported scrolling behavior. The fold now follows viewport geometry in both
  directions, including the horizontal rail. `paper-scroll.test.ts` covers
  reversal, returning from above, sideways travel and flat reading positions.

- **The plain product name flashed before its assembly intro.** TechText's
  server-rendered fallback was visible until its first canvas frame, so the
  completed name appeared before restarting as an animation. Intro fallbacks
  are now hidden in the initial HTML. Reduced motion, disabled JavaScript and
  unavailable canvas still show readable text. `TechText.test.ts` checks the
  actual server markup so first paint cannot regress to a visible static name.

- **Globe handoff exposed a blank page or the homepage footer.** Fast scrolling
  hid the globe before its scrubbed animation finished; page cleanup could also
  revert the shared globe's styles. A 2.5-second timeout uncovered the homepage
  even while navigation was pending. The globe now stays visible through the
  handoff, its shared styles are painted outside GSAP's page context, and the
  workspace controls the reveal. Homepage momentum stops during navigation.
  The footer was removed at the user's request. `world-stage.test.ts` covers
  cleanup and late updates after ownership transfers.
- **The expanded globe still left the viewport corners uncovered.** COBE draws
  the sphere at 80% of the canvas width. Coverage now includes that padding and
  a margin beyond the viewport diagonal; growth finishes before the handoff.
  Regression checks cover landscape, square-ish, and portrait viewports.

Every bug fixed on real data gets a regression test and a line here, naming what exposed it. This
list is why the same mistake is not made twice.

- **Feasibility normalised against a market that does not exist.** `MAX_BARRIER_LOAD` was the sum
  of all six barrier severities (13), so any realistic combination looked mild: a consumer bank
  (capital intensity + regulatory burden + switching costs = 7) scored **46** feasibility, cleared
  the floor of 35, and came back `BUILD_IT`. The design doc names this exact case as the one the
  signal exists to prevent. Replaced with `IMPASSABLE_BARRIER_LOAD = 8` -- two maximum-severity
  barriers plus a minor one. *Exposed by the "consumer neobank from two people, 2024" eval case on
  the harness's first run, which is the entire argument for shipping the harness in v1.*

- **Adapters searched every keyword at once.** `keywords.join(" ")` sent the whole keyword list
  to HN Algolia and GitHub as a single relevance query. More terms narrows a relevance match
  rather than widening it, so a six-keyword query returned **nothing** -- and because a failing
  gather is designed to degrade quietly, this surfaced as an honest-looking `GO FIND OUT` rather
  than as an error. Adapters now search `keywords[0]` only. The degraded-interview fallback was
  emitting the raw sentence as `keywords[0]`, which made it worse, so that now emits the three
  most meaningful words. *Exposed by `pnpm cli validate "a scheduling tool that handles timezones
  properly"` returning 0 HN results where the same adapter had returned 48 an hour earlier;
  after the fix, 50 and 30.* The lesson worth keeping: **graceful degradation hides bugs.** A
  system designed never to crash needs its quiet paths checked against real data, because a silent
  wrong answer looks exactly like a correct cautious one.

- **The redirect went silent exactly when the founder was right.** `chooseRedirect` dropped the
  complaint cluster the user's stated angle already addressed, on the reasoning that telling someone
  to do what they just said is worthless. But in a market whose *only* grievance is the thing they
  plan to fix, that leaves nothing to point at and the product's whole promise fails for that
  market. *Exposed by Dropbox 2007 on the eval harness's first run with the new assertion: the sole
  complaint was that sync broke, and the founder's plan was sync that works.* Now the matching
  cluster is ranked last rather than discarded, and when it is all there is the redirect confirms it
  with the evidence. Worth keeping: **a filter that is right in the common case can be catastrophic
  in the case the product exists for.**
