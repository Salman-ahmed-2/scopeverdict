# System Overview

## Purpose and scope

ScopeVerdict is a student-project idea exploration prototype. A user profile
(skills, available hours, team size, compute, goal, and interests) informs idea
drafting and evaluation. The system retrieves records from a local knowledge
base, produces dimension-level scores, and applies a deterministic rules engine
to return `GO`, `PIVOT`, `NO-GO`, or `INSUFFICIENT_EVIDENCE`.

The result is a structured decision aid, not proof of market demand, legal
clearance, or commercial viability. The seeded knowledge base is a deterministic
snapshot fixture and is not equivalent to current verified market research.

## Runtime shape

Local development runs the gateway as one Node.js process and computes
verdicts in-process. Docker Compose and Kubernetes can additionally run the
M11 verdict engine as an authenticated HTTP service:

```text
Browser (React SPA)
        │ HTTP / JSON, EventSource (SSE)
        ▼
server.ts (Express API + Vite dev middleware or static dist/)
        ├── m2: auth, profile, idea/version persistence ──┐
        ├── m3: in-process run orchestration               │
        ├── m4/m5: scouts and outbound-fetch wrapper       ├── SQLite
        ├── m6/m7: retrieval and niche summaries           │   data/scopeverdict.db
        ├── m8/m9/m10: draft and dimension scoring         │
        ├── m11: verdict computation ── HTTP (optional) ── Verdict service
        ├── m12: guardrails                              │
        └── m13: metrics, trace files, replay and eval ────┘
```

`server.ts` imports most backend modules directly. When
`VERDICT_SERVICE_URL` is configured, workflow verdict calculations use the
authenticated M11 HTTP service; local development without that setting keeps
the in-process implementation. M5 uses Redis for external-response cache
entries when `REDIS_URL` is configured; other cache keys and run state remain
in memory. Records are persisted to SQLite and detailed trace steps are
appended to JSONL files. PostgreSQL is not connected to application
persistence. The browser API client keeps the current token in JavaScript
memory.

Development runs Express and Vite together. Production mode serves `dist/`
from Express after a frontend build. The separate `services/` Dockerfiles and
`k8s/` manifests are deployment experiments and are not the topology shown
above; refer to [Deployment Architecture](deployment-architecture.md).

## Request and workflow boundaries

### Browser/API boundary

The Express layer in `server.ts` owns `/api/*`, applies JSON parsing and a
process-local IP rate counter, attaches `requireAuth` to most product routes,
and maps validation failures to HTTP responses. The health, readiness, and
metrics routes are unauthenticated. The browser sends the signed token in an
`Authorization: Bearer` header; the auth middleware also accepts a query-string
token for event-stream clients.

### Persistence boundary

`src/server/db/database.ts` opens `data/scopeverdict.db` with Node's
`DatabaseSync`, enables WAL and foreign keys, and executes the schema script.
`src/server/m2/profileService.ts` stores profile, idea, version, verdict, and
dimension data. `src/server/m6/ingestion.ts` writes cards, chunks, sources, and
niche statistics. There is one shared database file per process working
directory; this is not a horizontally scaled persistence arrangement.

### Workflow boundary

`src/server/m3/orchestrator.ts` owns active runs in a module-level Map. A run
emits step/state events and records trace lines as it progresses. Clients can
read the live state with `GET /api/runs/:id` and subscribe with the
corresponding `/events` endpoint. A restart loses active run state and SSE
subscribers; SQLite and trace files remain.

### Outbound-data boundary

Scout code calls `fetchThroughToolLayer()` in M5 rather than calling `fetch()`
directly. The wrapper validates URL scheme and hostname against a fixed
allow-list, blocks common private IPv4/hostnames, rate-limits by hostname,
caches successful responses, imposes a timeout, and applies pattern-based
content sanitization. These controls are defense-in-depth, not a complete
network sandbox: the helper does not implement DNS/IP pinning, redirect
revalidation, robots.txt enforcement, or broad HTML parsing. Kubernetes
NetworkPolicy behavior was verified on the local Docker Desktop cluster after
installing Calico: gateway HTTPS egress succeeded, while an isolated
non-gateway pod's external HTTPS request was denied after DNS resolution. This
does not establish that every pre-existing cluster pod was migrated or
policy-tested.

## Main data flow

1. A user signs in and loads a profile and saved ideas.
2. Discover or Validate creates an asynchronous in-memory run.
3. The workflow uses the user's profile and calls local modules for search and
   scoring. Verdict computation is local unless the authenticated M11 service
   is configured. Optional external calls are limited to
   configured scorer/Gemini requests and scout APIs routed through M5.
4. The M11 verdict engine reads `config/verdict-rules.json`; no LLM produces
   the final verdict label.
5. Idea versions and verdict payloads are persisted in SQLite. Trace steps are
   written to `traces/<run_id>.jsonl`, and summary metrics are indexed in SQL.
6. The API returns results and streams events to the browser.

## Decision and trust boundaries

- **Verdict vs scoring:** M10 may return structured scores. M11 applies gates,
  weights, thresholds, confidence, sensitivity, and What-If rules.
- **External evidence vs local fixture:** Scouts can attempt live API reads,
  but fallback cards and the bulk seed snapshot are generated locally. A record
  marked with an example or local URL must not be presented as a verified
  company, product, or source.
- **User input vs external text:** Both are screened with simple regex-based
  sanitization. Sanitization is not a substitute for context-aware prompt
  isolation or a complete safety filter.
- **Data isolation:** API reads of a user's ideas/runs check ownership. The
  prototype does not provide production-grade session storage, distributed
  authorization, or multi-tenant infrastructure.

## Source map

| Concern | Main implementation |
|---|---|
| Startup and HTTP routes | `server.ts` |
| React shell and API client | `src/App.tsx`, `src/utils/apiClient.ts` |
| Auth, profile, idea versions | `src/server/m2/` |
| Discover and Validate run state | `src/server/m3/orchestrator.ts` |
| Scouts and controlled outbound fetch | `src/server/m4/scouts.ts`, `src/server/m5/toolLayer.ts` |
| Seed, ingestion, retrieval, niches | `src/server/m6/`, `src/server/m7/` |
| Idea drafting and dimension scoring | `src/server/m8/`, `src/server/m9/`, `src/server/m10/` |
| Verdict and guardrails | `src/server/m11/`, `src/server/m12/` |
| Traces, replay, metrics and eval | `src/server/m13/` |
