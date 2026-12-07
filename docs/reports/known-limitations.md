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
3. **Default scores are computed suggestions.** M9 derives feature scores with
   hard-coded heuristics. M10 can use `SCORER_URL` or Gemini, but no model
   weights ship with the application. The checked-in FastAPI scorer returns a
   fixed score. The fine-tuning dataset builder requires supplied labels but
   cannot verify their provenance or reviewer attestations.
4. **Evaluation summaries are not all recomputed.** The retrieval test computes
   Recall@5 from local fixtures. The AgenticOps harness reports fixed retrieval
   summary fields and reads the fine-tuning comparison from JSON. Benchmark
   numbers need independent reproduction before use as performance claims.
5. **Niche trend values are seeded.** The application reads stored labels and
   monthly samples; it does not infer a live trend from independently gathered
   market time series.

## Runtime and persistence

6. **Single-process run state.** Active run state and SSE event buffers are
   memory-only. Restart or multiple gateway replicas can lose/miss runs.
7. **SQLite is the only connected database.** `DATABASE_URL` is not used to
   configure a Postgres adapter. PostgreSQL resources from the earlier
   deployment experiment may remain in an existing cluster, but are no longer
   part of the active manifests and are not connected to the application.
8. **Most cache state is process-local.** `REDIS_URL` enables shared M5
   outbound-response caching, but other cache keys and rate counters remain
   process-local and reset on restart.
9. **Session secret must be stable.** If `SESSION_SECRET` is omitted, a random
   in-memory key is generated at startup and existing tokens become invalid
   after a restart.
10. **Trace files contain inputs and outputs.** JSONL traces can contain user
    text and must be treated as potentially sensitive data. No retention,
    redaction, or access-control policy for local files is implemented.

## Safety and external integrations

11. **M5 is not a complete SSRF defense.** DNS is not pinned, response-size
    controls are incomplete, alternate IP encodings may evade local parsing,
    and `robots.txt` is not implemented. Redirect targets are revalidated
    through the allow-list and private-host checks. Use an egress proxy/firewall
    and network-level controls for production.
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
16. **Gateway decomposition is partial.** M3, M5, M6, M11, and M13 now have
    internal HTTP entry points, but the gateway still invokes M3, M5, M6, and
    M13 in-process. M3 run state is process-local, so its independent API is
    not a replacement for the gateway workflow.
17. **Redis has a narrow role.** Compose and Kubernetes Redis support M5
    outbound-response caching only; most cache keys and rate counters remain
    local.
18. **The expanded Kubernetes topology needs rollout verification.** The
    manifests define seven application workloads, but the live cluster last
    verified only gateway, M11 verdict, and Redis. New images, service-to-
    service calls, rollback across all workloads, PostgreSQL persistence,
    ingress/TLS, and migration of unrelated pre-existing pods remain
    incomplete or unverified.
19. **CI coverage is structural.** Image builds, YAML parsing, and unit tests
    do not constitute a cluster integration, penetration, load, or browser
    end-to-end test.

## Before production use

- Replace synthetic corpus records with licensed, attributable sources and
  retain reliable provenance/freshness metadata.
- Validate score quality with independently labelled data, reproduce
  benchmark results, and document uncertainty to users.
- Implement durable jobs, shared persistence/cache, robust auth/session
  controls, transaction boundaries, backups, and data retention.
- Harden external fetching (redirect and DNS handling, response limits,
  egress proxy, provider-specific compliance) and test with adversarial input.
- Complete deployment/service contracts, secret management, health checks,
  security scans, and live cluster verification.
- Add user-visible data deletion, privacy notice, monitoring, and incident
  response procedures.
