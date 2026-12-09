# ScopeVerdict

ScopeVerdict is an academic prototype for helping students discover and evaluate
software project ideas. It combines a React workspace, an Express API, a local
knowledge base, profile-aware scoring, and a deterministic verdict engine. A
verdict is a decision aid: it is not market research, legal advice, or a promise
that a project will succeed.

## What the application does

- **Discover** drafts several ideas for a chosen niche, attaches knowledge-base
  evidence, uses a bounded skeptic/critic pass to reject over-scoped proposals,
  scores the remaining drafts, and saves them to the signed-in user's workspace.
- **Validate** accepts an idea, may ask for missing risk information, optionally
  asks before deep-search work that exceeds the configured budget, retrieves
  evidence, scores six dimensions, and computes a verdict.
- **Inspect and refine** shows saved idea versions, supports evidence-based
  challenges and What-If versions, and compares ideas.
- **Explore evidence and operations** exposes knowledge-base search, niche
  summaries, run traces, metrics, and the evaluation harness.

The verdict engine is deterministic for the same scores, profile, and rules.
Scoring inputs are currently a mix of locally computed heuristic features and
an optional external scorer or Gemini fallback; the code does not ship trained
model weights. See [the implementation status](docs/reports/implementation-status.md)
and [known limitations](docs/reports/known-limitations.md) before treating
prototype behavior as production-ready.

## Run locally

### Requirements

- Node.js 22 or newer (the server uses the built-in `node:sqlite` API).
- npm.

### Install, test, and launch

```bash
make run
```

`make run` checks for Node.js 22 or newer, installs locked dependencies if
they are missing, then starts the development server. Open
<http://localhost:3000>. Press `Ctrl+C` to stop it.

For manual setup and checks:

```bash
npm ci --legacy-peer-deps
npm run lint
npm test
npm run build
npm run dev
```

The repository tracks `package-lock.json`. The current dependency ranges have
a Vite/esbuild peer-version mismatch with some npm resolvers, so install and CI
commands use `--legacy-peer-deps`. See the
[known limitations](docs/reports/known-limitations.md).

Open <http://localhost:3000>. Choose **Continue as Demo Student** or register an
account. The demo route creates/loads a demo account and sample ideas. Local development
without `DATABASE_URL` stores SQLite data in `data/scopeverdict.db`; generated
traces are written under `traces/`. `docker compose up --build` uses persistent
PostgreSQL and Redis services.

Most workflows run locally without credentials. Copy `.env.example` to `.env`
only when you want to configure optional integrations:

| Variable | Purpose | Notes |
|---|---|---|
| `PORT` | HTTP port | Defaults to `3000`. |
| `SESSION_SECRET` | Signs session tokens | Set a stable random secret outside local throwaway development. If omitted, a new in-memory secret is generated at process startup and existing tokens stop working after restart. |
| `BUDGET_DEFAULT_USD` | Per-run approval threshold | Defaults to `0.15`; used by the Validate deep-search approval flow. |
| `GEMINI_API_KEY` | Hosted Gemini scoring fallback | Optional. A key is required for hosted scoring; do not commit it. |
| `SCORER_URL` | Optional `/score` endpoint | The scorer client validates the response and falls through to its local/hosted path when unavailable. |
| `GITHUB_TOKEN` | Higher GitHub API rate limits | Optional; used by GitHub scout requests. |
| `DATABASE_URL` | PostgreSQL connection string | When set, the async PostgreSQL adapter is selected and applies versioned SQL migrations. Leave empty for local SQLite. |
| `REDIS_URL` | Optional shared cache URL | When set, M5 response and knowledge-base retrieval caches and verdict entries use Redis with TTLs; other runtime caches remain process-local. |
| `SCOPEVERDICT_DB_PATH` | SQLite database path | Optional local/test override; `:memory:` creates an isolated in-memory database. |
| `PRODUCT_HUNT_TOKEN`, `REDDIT_CLIENT_ID`, `REDDIT_CLIENT_SECRET`, `APP_URL` | Reserved integration settings | These are listed in the example environment, but are not used by the current application paths. |

Never put secrets in frontend code, checked-in environment files, or sample
configuration. More about the architecture, endpoints, database, scoring, and
operations is in the [documentation index](docs/README.md).

To run the containerized gateway and the M11 verdict service together, use
`docker compose up --build`. This requires Docker Compose; Redis is used by
M5 for shared external-response caching.

## Common development commands

| Command | What it does |
|---|---|
| `make run` | Checks the Node.js version, installs dependencies if missing, and starts the app. |
| `npm run dev` | Starts `server.ts` with `tsx`; Express serves the API and Vite's development middleware serves the SPA. |
| `npm start` | Starts the same TypeScript server with `NODE_ENV=production`; build the SPA first. |
| `npm run lint` | Runs `tsc --noEmit` using `tsconfig.json`. |
| `npm test` | Runs Node's test runner through `tsx` for the server test files. |
| `npm run build` | Builds the browser application with Vite into `dist/`. |
| `npm run preview` | Starts Vite's static preview server for the built frontend; it does not replace the Express API server. |

Useful focused checks:

```bash
npx --yes tsx --test src/server/m11/verdictEngine.test.ts
npx --yes tsx --test src/server/m5/toolLayer.test.ts
npx --yes tsx --test src/server/m6/knowledgeBase.test.ts
npx --yes tsx --test src/server/m12/criticGuardrails.test.ts
npx --yes tsx --test src/server/m13/agenticOps.test.ts
```

## Repository map

| Path | Contents |
|---|---|
| `server.ts` | Express routes, middleware, startup, seed/demo setup, and SPA serving. |
| `src/App.tsx`, `src/components/` | React workspace and feature views. |
| `src/server/m2/` | Authentication, profiles, and idea/version persistence. |
| `src/server/m3/` | Discover/Validate orchestration, run state, and SSE event replay. |
| `src/server/m4/`–`m8/` | Scouts, controlled fetch, ingestion/retrieval, niche analysis, and idea drafting. |
| `src/server/m9/`–`m12/` | Dimension scoring, deterministic verdicts, and guardrails. |
| `src/server/m13/` | Trace files, operations metrics, replay, drift, and evaluation harness. |
| `src/server/db/`, `src/server/cache/`, `src/server/schemas/` | SQLite initialization, in-process TTL cache, and shared contracts. |
| `migrations/` | Versioned relational schema files applied to PostgreSQL or the local SQLite fallback. |
| `config/`, `rubrics/`, `prompts/` | Verdict thresholds/weights, scoring anchors, and prompt registry metadata. |
| `eval/`, `src/server/**/*.test.ts` | Retrieval queries, labelled evaluation data, benchmark metadata, and tests. |
| `jobs/finetune/` | Dataset generation, training, and a small scorer HTTP service example. |
| `services/`, `docker-compose.yml`, `k8s/`, `Jenkinsfile`, `.github/workflows/` | Gateway/M11 container wiring plus other deployment experiments; see architecture caveats in the docs. |
| `docs/` | Architecture, requirements, API/schema, decisions, operations, and limitations. |

## Architecture at a glance

Local development runs one Express process with backend modules imported into
`server.ts`. Compose/Kubernetes additionally route M11 verdict computations to
an authenticated HTTP service. Kubernetes also defines separate HTTP entry
points for M3, M5, M6, M10's fixed-score example, and M13. The gateway still
runs most workflows in-process and does not route them through those entry
points. Redis is used for M5 response caching; PostgreSQL is not connected to
persistence.

The typical Validate path is:

1. Authenticate and validate the submission.
2. Screen user-entered text and request missing risk details when required.
3. If deep search is requested, ask for approval when projected cost exceeds
   the run budget; an approved run can call the Hacker News scout.
4. Retrieve relevant evidence from SQLite using lexical and hashed-vector
   ranking fused with reciprocal-rank fusion.
5. Compute six dimension scores, using the configured rubric and optionally
   consulting `SCORER_URL` or Gemini.
6. Apply evidence, feasibility, risk, and duplicate gates and compute the
   weighted verdict, confidence, stability, and What-If suggestions, locally
   or through the configured M11 service.
7. Save an idea version, trace the steps, and stream run events over SSE.

See [System Overview](docs/architecture/system-overview.md) for boundaries and
[Validate Workflow](docs/architecture/validate-workflow.md) for details.

## Containers and Kubernetes

`docker compose up --build` starts the gateway, authenticated M11 verdict
service, and Redis. The gateway uses Redis for shared M5 outbound-response
caching, but continues to use SQLite for persistence and process-local caches
for other keys. The other Kubernetes service images are not yet independently
callable services. Treat these manifests as work in progress, not as a
verified production deployment. Read
[Deployment Architecture](docs/architecture/deployment-architecture.md)
before deploying.

## Contributing

Create a focused branch, keep changes small, and run the relevant typecheck,
tests, and build. Pull requests to `main` run the configured checks in
`.github/workflows/pr-checks.yml`. The workflow also builds each service image
and validates Kubernetes YAML; passing those checks does not prove that the
distributed deployment is operational. See
[contribution guidance](.github/CONTRIBUTING.md).
