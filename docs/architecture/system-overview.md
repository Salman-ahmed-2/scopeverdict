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
        ├── m3: PostgreSQL queue workers + SQL run state   │
        ├── m4 scouts ── HTTP (configured) ── M5 tools service
        ├── m6/m7: retrieval and niche summaries           │   data/scopeverdict.db
        ├── m8/m9/m10: draft and dimension scoring         │
        ├── m11: verdict computation ── HTTP (optional) ── Verdict service
        ├── m12: guardrails                              │
        └── m13: metrics, SQL traces, replay and eval ─────┘
```

`server.ts` imports most backend modules directly. When
`VERDICT_SERVICE_URL` is configured, workflow verdict calculations use the
authenticated M11 HTTP service; local development without that setting keeps
the in-process implementation. When `TOOLS_SERVICE_URL` is configured, M4
scouts send fetches to the authenticated M5 HTTP service; otherwise local
development calls M5 in-process. The tools service uses Redis for external
response and robots-policy caches when `REDIS_URL` is configured. The gateway
and M5 also share sliding-window IP/domain rate limits through Redis. Without Redis these cache and rate-limit paths use process-local memory.
PostgreSQL-backed workflow runs are claimed from a durable queue and SSE
subscribers poll persisted events; SQLite development keeps execution in
process. Expired worker leases fail runs rather than replaying possible side
effects. The browser API client keeps the current token in JavaScript memory.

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
dimension data; M3 stores run snapshots and PostgreSQL queue jobs in the same
configured database.
`src/server/m6/ingestion.ts` writes cards, chunks, sources, and niche
statistics. SQLite uses one database file per process working directory;
PostgreSQL can be shared across gateway and orchestrator worker processes.

### Workflow boundary

`src/server/m3/orchestrator.ts` persists run snapshots and event history in
SQL. With PostgreSQL, workers claim jobs under row locks and renew leases;
multiple gateway/orchestrator processes can share the queue. SSE subscribers
remain connected to their serving process and poll persisted events for
cross-process updates. Expired jobs are marked failed instead of automatically
replayed, because side effects may already have occurred. SQLite development
continues to execute runs in-process.

### Outbound-data boundary

Scout code calls the M5 client rather than calling `fetch()` directly. When
configured, the gateway sends an authenticated request to the tools service,
which applies URL allow-listing, DNS/IP checks and pinning, robots rules,
bounded responses, redirects, caching, and sanitization. In local development
without `TOOLS_SERVICE_URL`, the client uses the same M5 implementation
in-process. Kubernetes NetworkPolicy still permits public HTTPS egress from
gateway, orchestrator, and tools pods because configured scorer/Gemini calls
also originate in the application processes; narrowing this policy requires
routing those integrations through controlled egress as well.

## Main data flow

1. A user signs in and loads a profile and saved ideas.
2. Discover or Validate creates a SQL-persisted run snapshot. PostgreSQL
   deployments enqueue work for a worker; SQLite development executes it
   asynchronously in-process.
3. The workflow uses the user's profile and calls local modules for search and
   scoring. Verdict computation is local unless the authenticated M11 service
   is configured. Optional external calls are limited to
   configured scorer/Gemini requests and scout APIs routed through M5.
4. The M11 verdict engine reads `config/verdict-rules.json`; no LLM produces
   the final verdict label.
5. Idea versions, verdict payloads, and run snapshots are persisted in the
   configured SQL database.    Trace steps and summary metrics are stored in SQL; legacy JSONL traces are
   available only through the compatibility reader.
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
