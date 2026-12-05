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
   fixed score, and the checked-in fine-tune data builder generates synthetic
   formula-based examples.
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
   configure a Postgres adapter. A PostgreSQL StatefulSet is present in
   manifests but is not connected to the application.
8. **Cache is process-local.** `REDIS_URL` is unused by application code;
   cache contents and rate counters reset on restart.
9. **Session secret must be stable.** If `SESSION_SECRET` is omitted, a random
   in-memory key is generated at startup and existing tokens become invalid
   after a restart.
10. **Idea version writes are not fully transactional.** The code inserts
    related version/verdict/score rows without wrapping the entire operation in
    a transaction.
11. **Trace files contain inputs and outputs.** JSONL traces can contain user
    text and must be treated as potentially sensitive data. No retention,
    redaction, or access-control policy for local files is implemented.

## Safety and external integrations

12. **M5 is not a complete SSRF defense.** DNS is not pinned, response-size
    controls are incomplete, alternate IP encodings may evade local parsing,
    and `robots.txt` is not implemented. Redirect targets are revalidated
    through the allow-list and private-host checks. Use an egress proxy/firewall
    and network-level controls for production.
13. **Injection filtering is regex-based.** It catches a small set of patterns
    and strips raw HTML tags; it cannot guarantee safe treatment of arbitrary
    prompt or document content.
14. **Scouts are limited.** Live fetch implementations exist for Hacker News
    and GitHub. YC uses the offline snapshot path; Product Hunt/Reddit
    credentials are placeholders.
15. **No production privacy/legal review.** User-submitted text and profile
    details are stored locally; data governance, deletion workflows, and
    jurisdiction-specific compliance are not addressed.

## Build and deployment

16. **Dependency resolution is sensitive to peer ranges.** A committed lockfile
    is present, while CI and container installs use `--legacy-peer-deps`.
    Revisit the Vite/esbuild ranges and remove the compatibility flag when the
    dependency graph is fully aligned.
17. **Container/service split is incomplete.** Module Dockerfiles invoke
    library files that do not expose the HTTP interfaces expected of services.
    Gateway code does not call the separately declared services.
18. **Compose Redis is unused.** The Redis container is started but no Redis
    client is configured in the app.
19. **Kubernetes is unverified.** Image placeholders, DB/cache wiring, secrets,
    service endpoints, ingress/TLS, storage, and CNI policy enforcement require
    environment-specific work and live verification.
20. **CI coverage is structural.** Image builds, YAML parsing, and unit tests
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
