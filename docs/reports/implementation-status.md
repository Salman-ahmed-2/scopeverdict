# Implementation Status

**Reviewed:** 2026-12-09
**Scope:** Source-backed review of the current repository, not a production
readiness certification.

## Status summary

The local application has an end-to-end demo path for account
access, Discover, Validate, saved ideas, deterministic verdicts, knowledge-base
views, and operational screens. Many named modules are heuristic or
template-based. Compose and Kubernetes wire a standalone M11 verdict service
and Redis-backed M5 response cache. Other module boundaries, trained-model
runtime, and PostgreSQL persistence are not verified implementations.

| Area | Status | Source evidence and boundary |
|---|---|---|
| M1 UI/API | **Implemented in local app** | `server.ts`, `src/App.tsx`, `src/components/`; single Express process with Vite or static assets. |
| M2 auth/profile/ideas | **Implemented with SQLite fallback and PostgreSQL adapter** | `src/server/m2/`, `src/server/db/database.ts`; signed tokens and profile/idea persistence. PostgreSQL runtime integration is not yet verified. No auth lifecycle features expected of production services. |
| M3 workflows | **Implemented in process** | `src/server/m3/orchestrator.ts`; run object and SSE events live in a module-level Map. |
| M4 scouts | **Partial** | `src/server/m4/scouts.ts`; live Hacker News, GitHub, and Stack Exchange (Stack Overflow API) requests through M5, with offline fallback; no live YC path. |
| M5 fetch boundary | **Partial** | `src/server/m5/toolLayer.ts`; URL allow-list, private-host checks, redirect-hop revalidation (maximum three hops), and pattern sanitizer; no DNS pinning or robots policy. |
| M6/M6i knowledge base | **Implemented as local fixture/search** | `src/server/m6/`; deterministic 1,500+ card seed, one chunk per card, local lexical/hashed-vector search. Seed entries include synthetic data. |
| M7 niche summaries | **Implemented with seeded metadata** | `src/server/m7/nicheAnalyst.ts`; reads stored slope labels and monthly series, not a trained trend model. |
| M8 idea drafting | **Implemented as templates** | `src/server/m8/ideaGenerator.ts`; four deterministic drafts and two logged debate rounds. |
| M9/M10 scoring | **Local heuristic plus optional integrations** | `src/server/m9/validationAgents.ts`, `src/server/m10/scoringModel.ts`; six dimensions, local suggested scores, optional `SCORER_URL` or Gemini. |
| M10t fine-tuning | **Experimental assets only** | `jobs/finetune/`; a builder validates supplied labels and separates reviewer-attested evaluation examples from training by idea ID. It does not create or verify labels. The scorer server example returns a fixed score; no weights are checked in. |
| M11 verdict engine | **Local and standalone HTTP service paths tested** | `src/server/m11/verdictEngine.ts`, `src/server/m11/verdictServiceClient.ts`, `services/verdict/server.ts`; deterministic engine exposed through authenticated HTTP when configured. |
| M12 guardrails | **Implemented as narrow heuristics** | `src/server/m12/criticGuardrails.ts`; regex sanitization, cited-ID checks, text overlap, and budget comparison. |
| M13 operations | **Implemented for local process/files** | `src/server/m13/agenticOps.ts`; JSONL traces, SQL summaries, offline trace replay, metrics, and evaluation harness. |
| M14 delivery assets | **Gateway + M11 service deployed; configured PostgreSQL and shared cache** | Compose and Kubernetes configure PostgreSQL and Redis; Redis-backed M5 response, M6 retrieval, and verdict cache paths use TTLs. A live Kubernetes Discover workflow was tested before PostgreSQL wiring. PostgreSQL deployment/integration, remaining module services, and rollback remain unverified or incomplete. |

## Validation performed on 2026-12-06

The following checks completed successfully with the repository's installed
dependencies:

| Command | Result |
|---|---|
| `npm run lint` | Passed (`tsc --noEmit`). |
| `npx --yes tsx --test src/server/m5/toolLayer.test.ts src/server/m6/knowledgeBase.test.ts src/server/m11/verdictEngine.test.ts src/server/m12/criticGuardrails.test.ts src/server/m13/agenticOps.test.ts` | Passed: 13 tests, 0 failures. |
| `npx --yes tsx --test src/server/m11/verdictEngine.test.ts src/server/m11/verdictServiceClient.test.ts` | Passed: 6 tests, 0 failures; remote service response matches the local deterministic engine and rejects missing auth. |
| `npx --yes tsx --test src/server/m5/toolLayer.test.ts src/server/m4/scouts.test.ts src/server/m11/verdictServiceClient.test.ts` | Passed: 6 tests, 0 failures. |
| `python3 -m unittest discover -s jobs/finetune -p 'test_*.py' -v` | Passed: 3 dataset-builder tests. |
| `npm run build` | Passed; Vite production bundle completed without warnings. |
| Docker Compose gateway-to-Redis scout test | Passed: two live Hacker News scout calls produced one shared-cache hit. |
| Kubernetes gateway/verdict/Redis rollout | Passed: one replica of each ready; gateway health/readiness returned HTTP 200 and a repeated live scout recorded an M5 cache hit. |

The live Stack Overflow API scout returned eight cards from the deployed
gateway. After installing Calico v3.33.1 and recreating the gateway and
CoreDNS pods, an HTTPS request from the gateway returned HTTP 200; a temporary
non-gateway pod resolved DNS but its external HTTPS request timed out under the
default-deny policy. Calico reports all components available. These checks do
not establish model quality, full service topology, rollback behavior, or a
full browser journey; unrelated pre-existing pods were not restarted.

The M11 verdict service is deployed as
`localhost:5000/scopeverdict-verdict:20261206-m11-svc`; the gateway uses
`localhost:5000/scopeverdict-gateway:20261206-redis` and the internal service
token. Redis runs as an ephemeral Kubernetes cache. A Discover run through
the Kubernetes gateway completed with three survivors, exercising the
gateway-to-verdict HTTP call. PostgreSQL was not connected during that
deployment verification; the new adapter and manifests still require a live
integration run.

## Persistence changes verified on 2026-12-09

| Command/check | Result |
|---|---|
| `npm run lint` | Passed (`tsc --noEmit`). |
| `npm test` | Passed: 21 tests, 0 failures, using in-memory SQLite and a temporary trace directory. |
| `npm run build` | Passed; Vite production bundle completed. |
| Kubernetes YAML parsing | Passed for all `k8s/*.yaml` manifests. |

These checks do not replace live PostgreSQL migration/transaction tests or a
Redis connection, TTL, and invalidation integration test. Existing SQLite
records are not copied automatically when switching to PostgreSQL.

## Source-of-truth documents

- [Local Development Guide](../development-guide.md)
- [Module Responsibilities](../architecture/module-responsibilities.md)
- [Deployment Architecture](../architecture/deployment-architecture.md)
- [Verdict Calibration](../ml/verdict-calibration.md)
- [Known Limitations](known-limitations.md)
