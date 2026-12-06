# HTTP API Reference

The browser-facing API is implemented in `server.ts`. In Compose/Kubernetes,
verdict calculation is also exposed by the separate internal M11 service.
Unless otherwise noted, request and response bodies are JSON. Product routes
require a valid session token:

```http
Authorization: Bearer <token>
```

`requireAuth()` also accepts a `token` query parameter; this exists for
EventSource compatibility, but query tokens can be exposed in URLs and logs.
Prefer the Authorization header where the client supports it. Resource routes
for runs and ideas check that the requested record belongs to the authenticated
user.

## Internal M11 verdict service

The verdict service listens on port `8006` and is intended for gateway
service-to-service traffic, not direct browser use. The gateway enables this
path with `VERDICT_SERVICE_URL` and sends the matching `SERVICE_AUTH_TOKEN`.
Local development without `VERDICT_SERVICE_URL` uses the in-process engine.

| Method and path | Auth | Behavior |
|---|---:|---|
| `GET /api/health` | No | Returns `{ status: "ok", service: "scopeverdict-verdict" }`. |
| `POST /api/verdict/compute` | Internal bearer token | Accepts a `VerdictInput` JSON object and returns a deterministic `VerdictResult`. Missing/invalid token returns 401; malformed input returns 400; engine errors return 500. |

The gateway client applies a five-second timeout and surfaces non-success
responses instead of silently falling back to local computation.

## Other internal service APIs

These APIs are available on their listed ports for in-namespace callers. They
are not browser-facing routes. The gateway and standalone orchestrator can call
M5 through its service client when `TOOLS_SERVICE_URL` is configured; M3, M6,
and M13 are not otherwise wired through their HTTP APIs. M3, M5, M6, and M13
operation routes require `Authorization: Bearer <SERVICE_AUTH_TOKEN>`. Their `/api/health` and
`/api/ready` probes do not require a token.

| Service | Port | Method and path | Behavior |
|---|---:|---|---|
| M3 orchestrator | 8001 | `POST /api/runs/discover` | Creates a run from `{ userId, nicheWish }`; PostgreSQL enqueues it for a worker, while SQLite executes in-process. |
| M3 orchestrator | 8001 | `POST /api/runs/validate` | Starts a run from `{ userId, context, skipClarify? }`, where context follows `ValidationIdeaContext`. |
| M3 orchestrator | 8001 | `GET /api/runs/:runId`, `GET /api/runs/:runId/events` | Loads persisted run state or replays events; PostgreSQL SSE connections poll persisted event snapshots. |
| M3 orchestrator | 8001 | `POST /api/runs/:runId/question`, `POST /api/runs/:runId/approval` | Resumes a waiting run with an answer or `approve`/`decline` decision. |
| M5 tools | 8002 | `POST /api/tools/fetch` | Accepts `{ url, timeoutMs?, headers? }`; validates optional upstream header names/values, then applies URL checks, DNS pinning, robots rules, response bounds, rate limit, caches, timeout, redirect revalidation, and sanitization. Returns 422 when an external fetch is blocked or fails. |
| M6 knowledge base | 8003 | `GET /api/knowledge/stats`, `POST /api/knowledge/search` | Reads SQLite KB statistics or searches with `{ query, source?, niche?, afterDate?, limit? }`. |
| M10 scorer | 8004 | `GET /health`, `GET /ready`, `POST /score` | Loads the configured QLoRA adapter and Hugging Face base model at startup; readiness remains unavailable until loading succeeds. Requests are unauthenticated and must remain on a trusted local/internal network. |
| M13 AgenticOps | 8007 | `GET /api/ops/metrics`, `GET /api/ops/drift`, `GET /api/ops/traces/:runId?userId=...` | Returns local prototype metrics, drift output, or an ownership-checked trace. |

M6 and M13 read the shared SQLite/trace volumes in Kubernetes. These APIs
provide callable module boundaries, not distributed workflow durability or
multi-node database support.

The API rate limit is keyed by client IP. Health, readiness, and paths ending
in `/events` bypass it. When `REDIS_URL` is configured it is an atomic shared
sliding-window limit; without Redis it is local to the process.

## Health and metrics

| Method and path | Auth | Behavior |
|---|---:|---|
| `GET /api/health` | No | Returns `{ status: "ok", service: "scopeverdict-gateway", ts }`. Process liveness only. |
| `GET /api/ready` | No | Reads knowledge-base statistics and returns `{ ready: true, cards, chunks }`; query failure returns 503 with `{ ready: false, error }`. |
| `GET /api/metrics` | No | Returns AgenticOps counters, cache/tool/scorer telemetry, recent run summaries, and registry metadata. |

## Authentication and profile

| Method and path | Body | Success |
|---|---|---|
| `POST /api/auth/register` | `{ "email": "...", "password": "...", "name": "optional" }` | 201 with `{ token, user, profile }`. Email is normalized; password must be at least 6 characters. Invalid email/password returns 400; duplicate email returns 409. |
| `POST /api/auth/login` | `{ "email": "...", "password": "..." }` | 200 with `{ token, user, profile }`; invalid credentials return 401. |
| `POST /api/auth/demo` | No body required | 200 with a token, demo user, and profile. |
| `GET /api/profile` | — | `{ user, profile }` for current token subject. |
| `PUT /api/profile` | Profile fields below | `{ profile }`; invalid data returns 400. |

Profile request fields:

```json
{
  "skills": ["typescript", "react"],
  "hours_per_week": 12,
  "weeks_available": 12,
  "team_size": 2,
  "compute": "laptop",
  "goal": "portfolio",
  "interests": ["devtools"]
}
```

Hours are 1–80 per week, weeks 1–104, team size 1–12. `compute` is `laptop`,
`free_gpu`, or `paid`; `goal` is `startup`, `portfolio`, or `course_project`.
At least one skill is required. Interests default to `devtools`. On profile
update the application invalidates verdict cache keys.

## Discover and Validate runs

| Method and path | Body | Success |
|---|---|---|
| `POST /api/discover` | `{ "nicheWish": "devtools" }` (optional) | 202 `{ runId, status }`. Missing/empty niche defaults to `devtools`. |
| `POST /api/validate` | `{ title, summary, problem, customer?, nicheTags?, estimatedHours?, deepSearch?, riskNotes?, skipClarify? }` | 202 `{ runId, status }`; invalid idea input returns 400. |
| `GET /api/runs/:id` | — | Persisted run status (`queued`, `running`, `awaiting_question`, `awaiting_approval`, `completed`, or `failed`), costs, steps, pending clarification/approval, result, or error. |
| `GET /api/runs/:id/events` | — | `text/event-stream`; replays persisted events, then emits `step`, `question_required`, `approval_required`, `complete`, or `error`; PostgreSQL subscribers poll shared state. |
| `POST /api/runs/:id/answer` | `{ "answer": "..." }` | `{ ok: true, status }`; empty answer returns 400, invalid run state returns 409. |
| `POST /api/runs/:id/approve` | `{ "decision": "approve" }` or `{ "decision": "decline" }` | `{ ok: true, status }`; invalid decision returns 400 and invalid run state returns 409. |

Idea input validation requires title length 3–120, summary/problem length
at least 10, and estimated hours 5–2000 (default 120). Customer and niche
defaults are applied by the schema helper. `deepSearch` is Boolean-converted;
`skipClarify` is read by the route and skips the initial question check.
With PostgreSQL, jobs and continuation requests are stored transactionally in
the shared queue. Workers renew leases; expired jobs are failed rather than
replayed, because side effects may not be idempotent. SQLite development keeps
execution in-process.

Example:

```bash
curl -sS -X POST http://localhost:3000/api/validate \
  -H 'Authorization: Bearer YOUR_TOKEN' \
  -H 'Content-Type: application/json' \
  -d '{
    "title":"Local migration impact checker",
    "summary":"Preview database migration impact before a release.",
    "problem":"Teams discover incompatible schema changes after deployment.",
    "customer":"Small backend teams",
    "nicheTags":["devtools"],
    "estimatedHours":100,
    "riskNotes":"Uses local schema metadata only."
  }'
```

The workflow can return immediately with `awaiting_question` or
`awaiting_approval`; inspect the run or subscribe to events rather than assuming
the initial 202 means the evaluation is finished. See
[Validate Workflow](../architecture/validate-workflow.md).

## Ideas, versions, challenge, and What-If

| Method and path | Body/query | Behavior |
|---|---|---|
| `GET /api/ideas` | — | `{ ideas }` containing the user's latest version for each idea. |
| `GET /api/ideas/:id/versions` | — | Idea metadata and its versions, newest first; 404 if not owned/found. |
| `POST /api/ideas/:id/challenge` | `{ dimension?, objection?, evidenceIds? }` | Checks the objection against stored/retrieved evidence, may penalize the chosen dimension, writes a new version, returns `{ challenge, version, verdict }`. |
| `POST /api/ideas/:id/whatif` | `{ dimension?, delta?, changeLabel? }` | Applies a score or hours adjustment, recomputes a verdict, and saves a new version. |
| `GET /api/compare?ids=id1,id2` | Comma-separated IDs | `{ compared }`, filtered to the user's ideas and capped at four IDs. With no IDs, returns up to the first two ideas. |

For challenge, the default dimension is the latest verdict's weakest dimension;
the default objection is a generic competitor concern. When no evidence IDs are
provided, the route defaults to the first evidence item. The critic verifies
citation IDs and limited text overlap. The score penalty applies only when its
check is accepted.

For What-If, `dimension: "hours"` changes estimated hours and reruns the
validation scorer; a scoring dimension changes that score by `delta` (default
1). The endpoint writes a new idea version. These endpoints are not equivalent
to editing a saved record in place.

## Knowledge base, niches, and scouts

| Method and path | Body/query | Behavior |
|---|---|---|
| `POST /api/kb/search` | `{ query?, source?, niche?, limit? }` | Returns `{ items, cached, totalScanned }`; default limit 12, clamped to 1–30. |
| `GET /api/kb/stats` | — | Card/chunk counts, counts by source/niche, latest ingestion, and freshness totals. |
| `GET /api/kb/niches?niche=...` | Optional substring filter | `{ niches }` with trend label, slope, gap cards, and monthly series. |
| `POST /api/scouts/run` | `{ source?, query? }` | Runs HN, GitHub, or snapshot fallback then ingests cards; returns scout result plus ingestion counts. |

The scouts route accepts `hackernews`, `github`, and `ycombinator`; an
unsupported or absent value defaults to Hacker News. Current live fetch logic
exists for Hacker News and GitHub only. The query defaults to `devtools`.

## AgenticOps and documentation data

| Method and path | Behavior |
|---|---|
| `GET /api/ops/overview` | Returns `{ metrics, drift, evaluation }`; evaluation is run synchronously. |
| `GET /api/ops/traces/:runId` | Returns `{ runId, steps }` from SQL trace records, with legacy JSONL fallback. |
| `POST /api/ops/replay/:runId` | Produces an offline replay summary from recorded trace steps; does not execute providers again. |
| `POST /api/ops/evaluate` | Runs the local evaluation harness synchronously. |
| `GET /api/docs/status` | Returns file contents for four ADR names and selected reports, or empty strings for missing files. |

The health/metrics and many API responses include prototype instrumentation and
seed-derived figures. They should not be treated as production SLOs or verified
model performance.

## Error behavior

Common response statuses are:

- `400`: invalid request data or unsupported decision value.
- `401`: missing, invalid, or expired token.
- `404`: requested run or idea is missing or not owned by the caller.
- `409`: run is not currently awaiting the requested answer/approval or email
  already exists.
- `429`: process-local rate counter exceeded.
- `503`: readiness query failed.

Errors use a JSON `{ "error": "..." }` payload where handled by the route or
authentication middleware.
