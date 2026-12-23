# Workspace setup

The workspace uses the existing AI and Tavily settings, local MySQL for saved
conversations, and Inngest for research that continues after the page closes.
All credentials belong in `apps/web/.env.local` or server environment settings.
Never put them in `NEXT_PUBLIC_*` variables or commit them.

## Topic map, blockers and report

The map groups saved research into six topics, with all findings and sources in
each topic's dialog. Separate blocker and concern cards attach to the idea.
Opening a completed research run automatically generates separately verified topic
summaries from its saved sources, including older runs. This uses the configured AI
models, with no additional Tavily credits. If generation fails, source excerpts stay
available and the user can retry. Empty topics remain Unknown.

Download report opens a dedicated preview and the browser's Print / Save as PDF
dialog. The report includes the researched idea version, sources, blockers, open
questions and the conclusion when available. No server process or new dependency
is required for the printable report.

Addressed obstacles retain their full card with “Addressed by you” and a saved
explanation. They can be reopened. This status is scoped to the research run and
does not establish a verified solution or alter the idea or deterministic score.
Optional fields in existing JSON rows provide compatibility; no migration is needed.
Existing development services should be run by the user as usual.

## Local development

The application and database both run locally. MySQL 8.4 runs in Docker:

- Container: `brainstorm-studio-local-db`
- Address: `127.0.0.1:55307`
- Database: `brainstorm_studio`
- Persistent volume: `brainstorm-studio-local-data`

Private local settings are in ignored `apps/web/.data/local-db.env`; the web
connection is already in `apps/web/.env.local`. Do not remove the named volume
unless you intend to erase saved conversations.

The private connection is already in `apps/web/.env.local`. In VS Code,
**Ctrl+Shift+B → Dev: app** starts the web app on 7654 and the research worker
in their own terminals. `Everything` additionally starts test and typecheck watchers;
these are development checks, not application services. The research task polls the app until
it is ready. The local database must already be running.

For separate manual terminals, use the same ports as the tasks:

```powershell
docker start brainstorm-studio-local-db
pnpm --filter @rc/web exec next dev -p 7654
pnpm dlx inngest-cli@1.49.0 dev --host 127.0.0.1 --no-discovery -u http://127.0.0.1:7654/api/inngest
```

Before switching to these tasks, terminate the old tasks and stop any separately
running Inngest terminal. That older process may still target port 3000 and hold
port 8288. Changing the task file does not reconfigure an already running worker.
The app's `/api/inngest` route and the worker's registered callback must both use
7654. Open `http://127.0.0.1:8288` to inspect the worker.

The local worker currently keeps its queue in memory. A run already stuck at
"Waiting to start" may not resume after a worker restart. Stop that research in
the workspace, then start a new run after the worker is connected; do not leave
the orphaned run blocking later requests.

Local background execution uses this non-production setting:

```dotenv
INNGEST_DEV=1
```

`DATABASE_URL` must be a `mysql://` URL using this isolated database name.
Never point the app at another project's database. The local application user can
bootstrap its own schema. Remote connections always verify TLS certificates.

Check the configured MySQL connection with a synthetic transaction that is
rolled back (the helper also supports local MySQL despite its name):

```powershell
pnpm exec tsx apps/web/scripts/check-tidb.ts
```

## Future deployment (not performed)

No website has been deployed and no Brainstorm cloud database is retained.
Create a separate cloud database only when deployment is requested later.
The `scripts/connect-tidb.ts` provisioning helper remains available for that
future task; do not run it as part of ordinary local development. It creates
a separate schema and restricted application login on a verified zero-spend
Starter instance. Hosted Inngest
would need its own Free app, `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY` and the
registered `/api/inngest` endpoint; remove `INNGEST_DEV` in production. Vercel
Fluid Compute supports the worker's 300-second invocation limit. Do not enable
a paid plan as part of setup.

Full workspace research starts with 20 Tavily credits and can expand in 20-credit
steps up to 100, only after new accepted findings or relevant original pages.
The full run has 180 seconds: 160 for research and 20 for final reporting. Focused follow-ups
are capped at 5 credits / 60 seconds. A shared database ledger verifies the free
plan and reserves before every request. Unknown usage and uncertain failures
never enable paid requests or automatic retries.

Core checks (alternatives, firsthand experiences, prices) precede funding,
operating costs, delivery and failures. Company leads are distinct from accepted
facts and can earn a targeted original-source search before a finding exists.
Each specific check has at most two distinct search approaches. Cached passages
are reused; a check can request its own targeted extract once if older snippets
were insufficient. Different accounts on one community host remain usable.

The reader selects valid numbered passages, and code copies the exact source text.
One local formatting retry never purchases another search. The preferred Gemini
tier verifies each fact with its surrounding context and financial metadata. If
that tier becomes unavailable, a separate reading pass uses the existing reader
model on saved passages for the rest of the run. Semantic rejections never trigger
that fallback. A reader authentication or rate-limit error stops web spending.

Two consecutive reading/source failures stop with partial findings saved. Original
sources, firsthand accounts and secondary reporting have explicit report labels.
Unverified leads never count as findings or verdict evidence. Reports describe
unresolved questions; credit limits remain in logs. Existing saved reports need
no migration. The standalone source client/CLI retains its default 20-credit limit;
the workspace explicitly configures the 100-credit adaptive ceiling.

## Saving and privacy

Workspaces belong to a random HttpOnly browser cookie. Only its hash is saved
in the local database. There are no user accounts or automatic recovery on another
device. Clearing the cookie loses access; workspaces remain stored. Report
links share only the resulting report, never the conversation.

If the database is missing, the opening screen explains that saving is not
connected. If Inngest is missing, chat can work but research cannot start. The
workspace never substitutes an invented result or recorded market for a user’s
idea.

## Verification

Normal checks use no live provider calls:

```powershell
pnpm test
pnpm typecheck
pnpm --filter @rc/web build
```

Run database/worker integration checks against a separate local MySQL database.
The suite refuses remote database URLs, so it cannot touch hosted data. Start the dedicated test container once:

```powershell
docker run --detach --name brainstorm-studio-test-db -e MYSQL_ROOT_PASSWORD=studio_test_local_only -e MYSQL_DATABASE=brainstorm_test -p 127.0.0.1:55306:3306 mysql:8.4
```

Reuse it with `docker start brainstorm-studio-test-db`. The password above is
only for this loopback-bound disposable test database.

```powershell
$env:STUDIO_TEST_DATABASE_URL='mysql://root:studio_test_local_only@127.0.0.1:55306/brainstorm_test'
pnpm exec vitest run apps/web/src/lib/server/studio-db.test.ts
```

These tests only accept loopback databases, use fake model/web responses, and
remove only the workspaces and reservations they create. They cover anonymous
ownership, concurrent writes, stale edits, idempotent messages, queues,
cancellation, credit limits, saved reports and replay without duplicate search.


### Research sources (2026-11-05)

Tavily research now chooses source preferences per question and searches every
check before follow-ups. Funding and valuation are separate checks; market size
and trends have their own graph topic. Optional finding metadata and coverage
are stored in existing JSON; old reports require no migration.

World Bank country indicators and Tavily-discovered Hacker News discussions
use keyless public APIs, with a combined cap of 12 direct requests per run.
No extra environment variables or accounts are needed. Country statistics are
context, never product-market estimates. These requests do not spend Tavily
credits, but AI verification still uses model quotas. Existing research run
credit limits and deadlines remain in place. Restricted review/community pages
remain gaps; there is no direct Reddit integration.

Read PIPELINE-NOTES.md for evidence rules, validation and known limits.
