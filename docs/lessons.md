# Lessons

Bugs that looked right until they met real data, and what each one taught.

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
