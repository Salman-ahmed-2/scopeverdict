# Development Guide

## Prerequisites and first run

Use Node.js 22+ and npm. Node 22 is important because persistence uses
`node:sqlite`; this repository does not install a separate SQLite package.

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
development computes verdicts in-process. `REDIS_URL` optionally enables
shared Redis caching for M5 external HTTP responses; other application cache
keys remain process-local. `docker compose up --build` starts the gateway,
verdict service, and Redis.

## Startup and local state

`server.ts` initializes the database and runs two setup paths before listening:

1. `getDb()` creates `data/scopeverdict.db` if it is missing, enables SQLite
   WAL and foreign keys, and executes `migrations/001_initial.sql`.
2. `ensureSeedKnowledgeBase()` checks for at least 1,500 cards and inserts its
   deterministic offline snapshot when the database contains fewer.
3. `seedDemoBaselineIdeas()` ensures the demo account has representative ideas
   on first use.

User/profile/idea and knowledge-base records live in SQLite. Trace step records
are appended to `traces/<run_id>.jsonl`; summary rows are stored in
`traces_index`. M5 outbound HTTP response cache entries use Redis when
`REDIS_URL` is configured and otherwise use the local TTL cache. Other cache
keys and active run objects remain process-local. Restarting the process
clears the local cache and active run state, although SQLite rows, Redis cache
entries (until expiry), and trace files remain.

Do not delete or replace the checked-in database as a casual troubleshooting
step: it may contain local data. If a clean fixture is needed, make a separately
named copy and point a test harness at that copy rather than modifying user data.

## Environment configuration

Copy `.env.example` to `.env` for optional local settings and keep `.env`
untracked. The most relevant variables are:

- `SESSION_SECRET`: stable HMAC signing key. The generated default is ephemeral,
  so demo and login tokens expire effectively at process restart.
- `BUDGET_DEFAULT_USD`: approval threshold for requested deep search.
- `GEMINI_API_KEY`: hosted fallback scorer credential.
- `SCORER_URL`: optional HTTP scorer base URL; the application appends `/score`.
- `GITHUB_TOKEN`: optional credential for GitHub scout rate limits.

`DATABASE_URL` is reserved; the current backend continues to use SQLite.
`REDIS_URL` optionally enables shared caching for M5 outbound HTTP responses.
The Product Hunt and Reddit credential names in `.env.example` are not
connected to current scout implementations.

## Tests and build

- `npm run lint` is the project TypeScript check (`tsc --noEmit`).
- `npm test` invokes Node's built-in test runner through `tsx`.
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

`GET /api/ready` runs knowledge-base statistics queries. Check the server error
output and confirm the SQLite database can be opened and initialized from the
repository root, where `migrations/001_initial.sql` is expected.

### A run is no longer available after restarting

Active runs are held in a module-level Map. Persisted traces and run summaries
may still exist, but the live run state is not restored from them.

## Contribution checklist

1. Keep the change scoped and update relevant documentation with behavior
   changes.
2. Run `npm run lint`, the smallest relevant test selection, and `npm run build`
   for UI or shared-contract changes.
3. Do not claim that deployment assets, benchmark numbers, or model weights have
   been executed unless you actually ran and recorded that validation.
4. Open a branch-based pull request; do not push directly to `main`.
