# Brainstorm Studio

Tells you whether your product idea is worth building, and shows the receipts. Every claim traces
to a real, clickable URL. It is willing to say **don't build this**.

```
$ pnpm cli validate "a link shortener with a nicer dashboard"

  DON'T BUILD IT
  high confidence - 4/4 sources returned

  Five products already do this and the people using them are not unhappy [sh_002].
  The only recurring grievance is that free tiers have narrowed [sh_004], which is
  a pricing complaint rather than a product one.

    decided by rule 4
```

---

## The idea

The category is full of AI "idea scorers". They all return the same thing: *your idea scores 7.5
out of 10, market size is large, competition is moderate.* No citations, always encouraging, read
once and never opened again.

This inverts it. It is an **evidence engine, not an opinion engine**, and the interesting
consequence is that it can be wrong in a way you can check.

---

## The one thing worth reading the code for

> **The rubric decides the verdict. The model never does.**

`packages/rubric` is pure TypeScript: no network, no model, no randomness, no I/O. Evidence goes
in, a verdict comes out, and the same evidence produces the same verdict on any machine on any
day. The model has exactly two jobs — turn a Reddit thread into structured evidence, and write the
explanation of a decision the code has already made.

Stated as a rule that can be enforced in review:

> **The model may classify and quote. Only the rubric may count.**

It may emit an evidence row with a URL, or pick from a closed enum. It may never emit a number
that reaches a verdict. This is tested rather than asserted — `run.test.ts` executes the whole
pipeline three times, with the normal prose model, with one that writes *"this is a terrible idea
and nobody wants it"*, and with one that throws. The verdict, the rule that fired, and every score
come back identical.

Three more guarantees are enforced in code rather than requested in a prompt:

- **The model never supplies a URL.** It references a source by index; the URL is attached from
  our own retrieved item. A hallucinated citation is unrepresentable, not merely discouraged.
- **Every extracted row is parsed against a schema and dropped if it fails.** A bad classification
  costs one row, not the run.
- **Every quote is checked against its source text.** A paraphrased quote is a fabricated one —
  the reader clicks through expecting those words and does not find them — so rows that fail
  are dropped and counted.
- **Every sentence without a resolvable evidence id is deleted before render** — silently, per
  sentence, and only for ids that actually exist. Silent because a flagged claim is still a claim
  to a reader who cannot audit it, and that reader is exactly who this is for.

---

## The four signals

| Signal | Question | The non-obvious part |
|---|---|---|
| Complaint density | Are users angry at what exists? | Measured **per competitor** as complaints over complaints-plus-praise. Dividing by everything a query returned measures the query, not the market. |
| The graveyard | Who died here, and why? | Cause of death flips the sign. Five execution failures and two acquisitions is an *attractive* market; two demand-side deaths is a wall. |
| Demand trajectory | Growing or dying? | Each series normalised by its own mean, so subscribers and downloads can be averaged. A missing series lowers confidence rather than skewing the score. |
| Entry feasibility | Could a small team actually enter? | Barriers arrive as cited evidence or are implied by a market-shape label. Never scored by a model. |

Four verdicts — `BUILD IT`, `BUILD IT DIFFERENTLY`, `DON'T BUILD IT`, `GO FIND OUT` — decided by
seven rules evaluated in order. Never a numeric score as the headline: a number invites argument
about the arithmetic instead of reading the evidence.

**Contentment is observed, never inferred from silence.** A market where users are happy and a run
where the gather came back empty produce the identical complaint count. Praise evidence is what
separates them, so `DON'T BUILD IT` requires positively observed satisfaction. Without that, the
harshest thing the tool can say would be indistinguishable from its own retrieval failure.

---

## Try it

```bash
pnpm install
pnpm cli validate "an app for dog walkers"
```

Works with no API keys at all — it will gather from Hacker News and GitHub, then tell you honestly
that it cannot judge without a model to read what it found.

```bash
pnpm test        # 182 tests
pnpm typecheck   # tsc -b, packages and the web app
pnpm evals       # 15 historical cases
pnpm web         # the app on localhost:3000
```

---

## Configuration

Everything is optional. A missing key lowers what the system can claim rather than stopping it.

**It runs on one free API key.** Copy `.env.example` to `.env.local`, get a key from
[Google AI Studio](https://aistudio.google.com/apikey), and fill in three variables:

```bash
CHEAP_API_KEY=your-key
CHEAP_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
CHEAP_MODEL=<the current Flash model id from your provider's model list>
```

That is the whole setup. The prose tier reuses the cheap tier unless configured separately.

For the new four-area research flow, also set `TAVILY_API_KEY` in
`apps/web/.env.local` (ignored by Git). Without it, the original HN/GitHub/Brave
flow remains available. The CLI reads process environment variables; on Node 24
you can load the same local file with:

```powershell
pnpm exec tsx --env-file=apps/web/.env.local packages/cli/src/index.ts validate "your business idea"
```

Tavily research checks competition, customers, prices/costs/funding, and delivery
requirements/failures before following important gaps. It reads original pages,
checks candidate passages in a second context pass, keeps source quotes and
links, and shows unanswered questions. Basic searches
and extraction share a **20-credit / 180-second ceiling**. No Tavily Research
endpoint, advanced searches, paid-plan fallback or automatic upgrade is used.
The free allowance is verified through `/usage` and cached for ten minutes to
respect that endpoint's limit, with shared process reservations checked before
every request. Unknown quota stops paid requests. Uncertain charges remain
reserved, so the displayed number can exceed actual provider usage.

Funding rounds and reported valuations are separate observations, never verdict
scores or invented totals. Important unanswered questions force `GO_FIND_OUT`.
Matching still uses keywords; the Tavily path always refreshes until we settle
the detailed reuse/freshness policy. Existing saved results remain readable.

| Variable | For | If unset |
|---|---|---|
| `CHEAP_API_KEY`, `CHEAP_BASE_URL`, `CHEAP_MODEL` | Interview, extraction, classification (~90% of tokens) | No interview and no extraction, so runs land on `GO FIND OUT` |
| `PROSE_*` | A better writer for the one explanation call per run | Reuses the cheap tier |
| `ANTHROPIC_API_KEY` | Prose via Claude Haiku 4.5, if you want to pay for it | Not used |
| `GITHUB_TOKEN` | Raises the GitHub rate limit | Unauthenticated search, enough for v1 |
| `BRAVE_API_KEY` | Web search: finds products and shutdown post-mortems outside developer venues | The `search` adapter is skipped, which costs no confidence |
| `TAVILY_API_KEY` | Four-area web research with original-page reading and a shared credit budget | Uses the original source flow |

Both tiers take any OpenAI-compatible `/chat/completions` endpoint, so Gemini, Groq, OpenRouter,
DeepSeek and a local Ollama are three-variable swaps rather than code changes. No model id is
defaulted: free tiers retire model names, and a stale default fails confusingly at request time
instead of clearly at startup.

**Why a free model is safe here.** The usual risk with a cheap extractor is that it paraphrases a
quote to read better, producing evidence whose words are not on the page it links to. Every quote
is checked against its source text and dropped if it is not there, and the number dropped is
reported in the trace. Verifying the extractor turned out to be a better investment than paying
for a smarter one.

```bash
pnpm cli config    # shows what is configured and what is missing
pnpm cli seed      # pre-research the demo markets
pnpm cli markets   # list what has been seeded
```

---

## Architecture

```
apps/web          Next.js - input, interview, streaming trace, verdict card, /v/[id]
packages/engine   interview -> canonicalize -> gather -> extract -> judge
packages/sources  SourceAdapter registry - hn, github
packages/rubric   4 signals -> verdict. Pure, deterministic, fully tested.
packages/shared   zod schemas and shared types
packages/cli      validate, seed, markets, config
```

Dependencies run strictly one way: `shared <- rubric`, `shared <- sources`,
`{shared, rubric, sources} <- engine`, `engine <- {cli, web}`. `rubric` importing `sources` or
`engine` would end its testability, so it never does.

**Degradation never throws.** A source that fails, is rate-limited, is missing a key, or **times
out** drops from the run and lowers confidence. Time is treated as one more way a source can fail,
which lets research stop at a wall-clock deadline and return partial findings.
The route sets `maxDuration = 300` for Vercel Fluid Compute, whose Hobby limit
supports the three-minute research budget. Without Fluid Compute, Hobby's
60-second ceiling cannot support this flow.

**Never silently wrong.** A cache hit names the market it matched and offers a way to reject it.
The system is allowed to be wrong; it is not allowed to hide it.

---

## Deploying

The website and workspace database currently run locally. Workspace storage is
MySQL 8.4 in Docker, bound to `127.0.0.1:55307`, with a persistent named volume.
The temporary Brainstorm TiDB database and dedicated login were deleted at the
user's request. Create cloud storage only when deployment is requested later.
Future website deployment can use Vercel Hobby with Fluid Compute (300s function cap).
Seed dossiers locally first so
the deployed site answers instantly from stored research rather than gathering live on every
visit.

The desktop workspace now uses MySQL for anonymous saved conversations, idea
revisions, map positions and research reports. Inngest runs checkpointed research
independently of the browser through the local development runner. Tests use a
separate Docker MySQL database. Setup and integration checks:
[`apps/web/WORKSPACE-SETUP.md`](apps/web/WORKSPACE-SETUP.md).

---

## What is deliberately not here

Direct `reddit`, `appstore`, `packages` and `trends` adapters; scheduled dossier refresh; semantic dedup; real embeddings for market
matching.

HN and GitHub are the original keyless sources. A timestamp alone is not a trend
series: comparable trend extraction remains unfinished. An archived repository
records closure without inferring the cause. Shared database storage and credit
reservations across multiple server processes also remain unfinished; the
current store is a local JSON file and the credit ledger is in memory.
