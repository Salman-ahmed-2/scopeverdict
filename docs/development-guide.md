# Development Guide

## Prerequisites and first run

Use Node.js 22+ and npm. Node 22 is required for the built-in SQLite fallback.
PostgreSQL is selected when `DATABASE_URL` is set; Redis is optional for local
development and used by Compose.

```bash
make run
```

`make run` checks the Node.js version, installs dependencies from the lockfile
if needed, and launches the app. Open <http://localhost:3000> and stop the
server with `Ctrl+C`. For manual setup and checks:

```bash
npm ci --legacy-peer-deps
npm run lint
npm test
npm run build
npm run dev
```

The repository tracks `package-lock.json`. Use `npm ci --legacy-peer-deps` for
a clean, lockfile-based install; the legacy peer-resolution flag is needed
because the declared esbuild range conflicts with the Vite version resolved by
npm. The pull-request workflow uses the same command.

The development server combines Express API routes and Vite middleware on port
3000 by default. `PORT` changes the listening port. Visit the URL printed by
the server and sign in with the demo button or register a local account.

There is no required model API key for the normal local workflow. Without a
configured remote scorer, `src/server/m10/scoringModel.ts` validates and returns
the locally suggested rubric scores. Gemini is an optional hosted fallback;
`SCORER_URL` is an optional HTTP scoring integration.
`VERDICT_SERVICE_URL` enables remote M11 verdict computation; the gateway
requires the matching `SERVICE_AUTH_TOKEN`. Without the service URL, local
development computes verdicts in-process. `DATABASE_URL` selects PostgreSQL;
if unset, local development uses SQLite. `REDIS_URL` enables shared M5 response,
retrieval-result, and verdict caches. `docker compose up --build` starts the
gateway, verdict service, tools service, fine-tuned scorer, PostgreSQL, and
Redis. The scorer requires the adapter to be extracted under
`model/scorer-lora-m10/` first.
`TOOLS_SERVICE_URL` enables the authenticated M5 HTTP boundary; without it,
local scout fetches use the same M5 implementation in-process.

To run the fine-tuned M10 adapter locally, see the setup commands in
[`model/README.md`](../model/README.md). The scorer service requires the
extracted adapter directory, downloads the configured Qwen base model from
Hugging Face on first startup, and listens on port 8004. Set
`SCORER_URL=http://127.0.0.1:8004` in the app environment to enable it, or use
the Compose scorer service described in the model guide. Model inference can
take up to 60 seconds per request; without a healthy scorer, the app uses its
existing local scoring path.

## Startup and local state

`server.ts` initializes the database and runs two setup paths before listening:

1. `initializeDatabase()` selects PostgreSQL from `DATABASE_URL` or SQLite
   from `SCOPEVERDICT_DB_PATH` (default `data/scopeverdict.db`), then applies
   unapplied SQL files from `migrations/` using `schema_migrations`.
2. `ensureSeedKnowledgeBase()` checks for at least 1,500 cards and inserts its
   deterministic offline snapshot when the database contains fewer.
3. `seedDemoBaselineIdeas()` ensures the demo account has representative ideas
   on first use.

User/profile/idea and knowledge-base records live in the selected SQL database.
Trace step records and summary rows are stored in SQL (`trace_records` and
`traces_index`). M5 outbound HTTP response and robots-policy,
retrieval-result, and verdict cache entries use Redis when `REDIS_URL` is
configured and otherwise use the local TTL cache. Remaining cache keys are
process-local. Gateway IP and M5 per-domain rate limits use Redis atomically
when configured and local in-memory counters otherwise. With PostgreSQL,
workflow runs are enqueued transactionally and claimed by workers using
`FOR UPDATE SKIP LOCKED`; worker leases are renewed while jobs execute, and SSE
subscribers poll persisted run events. A job whose worker lease expires is
failed rather than replayed because workflows can perform external or
non-idempotent side effects. SQLite development continues to execute runs
in-process. Redis cache entries (until expiry) and database rows remain after
restart. Old JSONL traces are still read as a local-only compatibility fallback.

Do not delete or replace the checked-in database as a casual troubleshooting
step: it may contain local data. If a clean fixture is needed, make a separately
named copy and point a test harness at that copy rather than modifying user data.

## Environment configuration

Copy `.env.example` to `.env` for optional local settings and keep `.env`
untracked. The most relevant variables are:

- `SESSION_SECRET`: stable HMAC signing key. Local development may leave this
  unset, but production requires a value of at least 32 bytes. Generate one
  with `openssl rand -hex 32` and keep it outside source control.
- `BUDGET_DEFAULT_USD`: approval threshold for requested deep search.
- `GEMINI_API_KEY`: hosted fallback scorer credential.
- `SCORER_URL`: optional HTTP scorer base URL; the application appends `/score`.
- `GITHUB_TOKEN`: optional credential for GitHub scout rate limits.
- `TOOLS_SERVICE_URL`: optional M5 service URL; Compose/Kubernetes configure
  this to route M4 scout requests through the authenticated tools service.
- `SERVICE_AUTH_TOKEN`: required when either internal service URL is set.

`DATABASE_URL` selects PostgreSQL when present; keep the password URL-encoded
and store the full URL in an untracked `.env`. If it is absent, the application
uses SQLite. `SCOPEVERDICT_DB_PATH` overrides the SQLite file path; `:memory:`
is intended for isolated tests. `REDIS_URL` optionally enables shared M5,
retrieval, and verdict caching.

Compose defaults to development mode and can generate an ephemeral session key.
For production, set `NODE_ENV=production` and provide a strong `SESSION_SECRET`.
Compose includes development-only PostgreSQL credentials. Set `POSTGRES_DB`,
`POSTGRES_USER`, and a unique `POSTGRES_PASSWORD` in an untracked `.env` before
using Compose beyond a local throwaway environment. Kubernetes expects the
`scopeverdict-postgres` Secret and a `scopeverdict-session` Secret containing a
`secret` key to be provisioned separately.
The Product Hunt and Reddit credential names in `.env.example` are not
connected to current scout implementations.

## Tests and build

- `npm run lint` is the project TypeScript check (`tsc --noEmit`).
- `npm test` invokes Node's built-in test runner through `tsx` with an in-memory
  SQLite database and a temporary trace directory, so it does not touch the
  checked-in database or traces.
- The PostgreSQL adapter integration check runs against PostgreSQL 16 in CI.
  To run it locally, set `DATABASE_URL` to a disposable database and execute
  `npx tsx --test src/server/db/postgres.integration.ts`; it applies all
  pending migrations and removes only its own test rows.
- `npm run build` checks/builds the browser bundle; it is not a backend type
  check, so run lint separately.
- The knowledge-base test seeds data and checks a 20-query Recall@5 minimum.
- Verdict, tool-layer, critic, and AgenticOps behavior have focused tests under
  `src/server/`.

The configured pull-request workflow installs from the tracked lockfile with
`npm ci --legacy-peer-deps`, runs type-check/build and selected tests, builds
each `services/*/Dockerfile`, runs a CRITICAL-severity Trivy scan, and parses
Kubernetes YAML. Those checks do not exercise the service-to-service runtime
topology.

## Common troubleshooting

### Node reports that `node:sqlite` is unavailable

Check `node --version`; use Node 22 or newer and rerun the server.

### Port 3000 is already occupied

Set `PORT` to an available port in `.env` or the shell environment, then restart.

### Login tokens stop working after a restart

Set a stable `SESSION_SECRET`. If it is unset, the server generates a fresh
random secret at startup, invalidating prior signed tokens.

### Gemini or live GitHub requests do not work

Confirm the relevant optional key is present in the server environment and that
the target endpoint is available. Local scoring and offline snapshot records
are the intended credential-free fallback paths. Do not paste credentials into
logs, issues, or commits.

### Readiness fails

`GET /api/ready` checks the database connection and knowledge-base statistics.
Check the server error output, confirm PostgreSQL is reachable when
`DATABASE_URL` is set, and ensure the versioned SQL files are present under
`migrations/`.

### A run was interrupted by a restart

Run snapshots and buffered events are stored in SQL. Paused runs can be resumed
by answering the pending question or approval. A run whose execution was
active during process loss is recorded as failed; re-run the workflow rather
than assuming it resumed automatically.

## Contribution checklist

1. Keep the change scoped and update relevant documentation with behavior
   changes.
2. Run `npm run lint`, the smallest relevant test selection, and `npm run build`
   for UI or shared-contract changes.
3. Do not claim that deployment assets, benchmark numbers, or model weights have
   been executed unless you actually ran and recorded that validation.
4. Open a branch-based pull request; do not push directly to `main`.
