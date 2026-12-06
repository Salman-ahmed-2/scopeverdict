# Known Limitations and Operational Prerequisites

This list is intentionally explicit: a polished UI or deterministic verdict
does not imply that the underlying evidence, model scores, or deployment are
production-grade.

## Data quality and scoring

1. **Seed corpus is a fixture.** `ensureSeedKnowledgeBase()` creates a
   deterministic 1,500+ record snapshot when fewer than 1,500 cards exist.
   Many records are generated from templates and use example/local URLs. They
   must not be presented as verified market sources.
2. **Retrieval is heuristic.** M6 uses lexical matching, hand-built 64-element
   hashed feature vectors, RRF, and a fixed date boost. It is not a learned
   embedding model or production search ranking system.
3. **Default scores are computed suggestions when `SCORER_URL` is unset.** M9 derives feature scores with
   hard-coded heuristics. M10 can call `SCORER_URL` (`jobs/finetune/serve_scorer.py` loading
   `model/scorer-lora-m10` over `Qwen/Qwen2.5-1.5B-Instruct`) or Gemini, and falls back to local
   heuristic suggestions when `SCORER_URL` is unconfigured or unavailable. Live Kubernetes inference
   with the 1.5B adapter requires mounting or baking `model/scorer-lora-m10` and raising the
   `scorer` pod memory limit above `192Mi`.
4. **Evaluation summaries are not all recomputed.** The retrieval test computes
   Recall@5 from local fixtures. The AgenticOps harness reports fixed retrieval
   summary fields and reads the fine-tuning comparison from JSON. Benchmark
   numbers need independent reproduction before use as performance claims.
5. **Niche trend values are seeded.** The application reads stored labels and
   monthly samples; it does not infer a live trend from independently gathered
   market time series.

## Runtime and persistence

6. **Workflow jobs use a PostgreSQL-backed queue, but execution is not
   replayable.** Workers claim jobs with row locks and renew leases; SSE
   subscribers poll persisted event snapshots. An expired job is failed rather
   than retried because workflow side effects are not guaranteed idempotent.
   Trace steps and run snapshots are stored in SQL, but full multi-replica
   deployment behavior still needs live verification. SQLite development
   remains single-process.
7. **PostgreSQL production rollout is not verified.** A PostgreSQL 16
   integration test is configured in CI against a disposable database and
   exercises migrations, parameterized CRUD, foreign keys, transaction
   rollback, concurrent queue claims, expired-lease failure, and trace
   persistence. The integration test also passed locally against a disposable
   PostgreSQL 16 instance. Existing SQLite data is not automatically copied
   into PostgreSQL, and production rollout, backup, and restore behavior still
   need verification.
8. **Runtime coordination is partly process-local.** With `REDIS_URL`, current
   shared cache paths and gateway/M5 sliding-window rate limits use Redis.
   Without Redis they use in-process memory. Some other caches remain local to
   each process; these prevent treating the whole application as horizontally
   scalable. New trace steps are stored in SQL; older JSONL files are supported
   only as local read fallbacks.
9. **Development session keys are ephemeral.** Local development may omit
   `SESSION_SECRET`, in which case a random key is generated and existing
   tokens become invalid after a restart. Production startup rejects a missing
   or shorter-than-32-byte secret.
10. **Run snapshots and trace records contain inputs and outputs.** SQL run
    snapshots and `trace_records` can contain user text and retrieved evidence
    and must be treated as potentially sensitive data. No retention, redaction,
    or access-control policy for legacy local trace files is implemented.

## Safety and external integrations

11. **M5 is not a complete SSRF defense.** Allow-listed DNS results are now
    checked and IPv4-pinned per request; response bodies are capped at 1 MiB,
    and redirects are revalidated before fetching. IPv6 requests are rejected.
    `robots.txt` rules are enforced before network requests and before cached
    responses are served, but the in-process parser supports core Allow/Disallow
    behavior only, caches for one hour, and fails closed on retrieval errors
    and statuses other than 2xx/404/410. The address classification needs
    ongoing review against IANA special-purpose allocations, and application
    checks do not replace an egress proxy/firewall or network-level controls.
12. **Injection filtering is regex-based.** It catches a small set of patterns
    and strips raw HTML tags; it cannot guarantee safe treatment of arbitrary
    prompt or document content.
13. **Scouts are limited.** Live fetch implementations exist for Hacker News,
    GitHub, and the public Stack Exchange API (Stack Overflow). YC uses the
    offline snapshot path; Product Hunt/Reddit credentials are placeholders.
14. **No production privacy/legal review.** User-submitted text and profile
    details are stored locally; data governance, deletion workflows, and
    jurisdiction-specific compliance are not addressed.

## Build and deployment

15. **Dependency resolution needs the legacy peer-resolution flag.** A
    committed lockfile is present, and CI uses `npm ci --legacy-peer-deps` for
    reproducible installs. Revisit the Vite/esbuild ranges and remove the
    compatibility flag when the dependency graph is fully aligned.
16. **Gateway decomposition is partial.** M4 fetches can be routed through the
    authenticated M5 HTTP service when `TOOLS_SERVICE_URL` is configured, and
    M11 has a configured service client. M3, M6, and M13 remain in-process in
    the gateway workflow. M3 uses a shared PostgreSQL job queue when configured,
    but the independent API is not a replacement for the gateway workflow.
17. **The expanded Kubernetes topology needs rollout verification.** The
    manifests define seven application workloads, PostgreSQL, and Redis, but
    the live cluster last verified only gateway, M11 verdict, and Redis. New
    images, service-to-service calls, PostgreSQL persistence, rollback across
    all workloads, ingress/TLS, and migration of unrelated pre-existing pods
    remain incomplete or unverified.
18. **CI coverage is structural.** Image builds, YAML parsing, and unit tests
    do not constitute a cluster integration, penetration, load, or browser
    end-to-end test.

## Before production use

- Replace synthetic corpus records with licensed, attributable sources and
  retain reliable provenance/freshness metadata.
- Validate score quality with independently labelled data, reproduce
  benchmark results, and document uncertainty to users.
- Implement resumable durable jobs, robust auth/session
  controls, transaction boundaries, backups, and data retention.
- Harden external fetching (redirect and DNS handling, response limits,
  egress proxy, provider-specific compliance) and test with adversarial input.
- Complete deployment/service contracts, secret management, health checks,
  security scans, and live cluster verification.
- Add user-visible data deletion, privacy notice, monitoring, and incident
  response procedures.
