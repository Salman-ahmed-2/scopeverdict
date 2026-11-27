# Module Responsibilities (M1–M14, M6i, M10t)

| Module | Name | Primary Responsibility | Key Interfaces |
|---|---|---|---|
| **M1** | Web UI & API Gateway | Single entry point; React SPA, auth middleware, rate limiting, input validation, SSE progress streaming | `/api/auth/*`, `/api/profile`, `/api/discover`, `/api/validate`, `/api/runs/:id/*`, `/api/ideas/*` |
| **M2** | Profile, Session & Cache | Relational persistence (`users`, `profiles`, `ideas`, `idea_versions`, `verdicts`, `dimension_scores`, `approvals`, `traces_index`, `conversations`) and TTL cache keyed by `profile_hash` & `rubric_version` | Repository & Cache service |
| **M3** | Orchestrator | State-machine supervisor for Discover and Validate workflows; parallel execution, retries, timeouts, budget enforcement, approval pause/resume, incremental What-If re-runs | `startDiscoverRun()`, `startValidateRun()`, `resumeApproval()`, `answerClarification()` |
| **M4** | Scout Agents | Official API connectors for Hacker News, GitHub, and YC Directory; scheduled and on-demand fetching routed exclusively through M5 | `runScout(source, query)` |
| **M5** | Tool Layer | Single controlled internet exit; domain allow-list, SSRF IP guard, per-domain rate limit, `robots.txt` check, response cache, prompt-injection sanitizer | `POST /internal/fetch` |
| **M6** | Knowledge Base (RAG) | Hybrid retrieval (BM25 + vector cosine similarity + RRF reranking), filters by source/niche/date, evidence IDs (`card_id#cN`), freshness & coverage metrics | `POST /internal/search`, `getRetrievalBenchmark()` |
| **M6i** | Ingestion Jobs | Repeatable deduplicating pipeline converting fetched/curated records into >=1,500 cards across 3+ sources, chunked with `card_id` preservation | `ingestBatch()`, `jobs/ingestion/` |
| **M7** | Niche & Trend Analyst | Clusters cards into named niches, calculates monthly time series (`niche_stats`), trend slopes (`rising`, `flat`, `saturated`), and gap citations | `analyzeNiches()` |
| **M8** | Idea Generator Agents | Ideator, Gap Analyst, and Skeptic debate up to 3 rounds; every proposal cites gap evidence; defeated ideas are dropped before validation | `runIdeationDebate()` |
| **M9** | Validation Agents | 4 parallel scorers (Demand & Pain, Competition & Differentiation, Feasibility, Risk & Learning) combining computed KB features + M10 model output | `scoreIdeaParallel()` |
| **M10** | Scoring Model | Fine-tuned 1B–3B rubric model endpoint with JSON schema validation, 1 retry, and Gemini (`gemini-4-hydrogen`) hosted fallback | `POST /internal/score` |
| **M10t** | Fine-Tuning Pipeline | Offline dataset curation (300+ examples, 60+ human-checked, idea-level split), QLoRA training script, and base vs fine-tuned vs hosted evaluation | `jobs/finetune/`, `eval/finetune/` |
| **M11** | Verdict Engine | Pure deterministic rules: 4 Hard Gates, goal-weighted score, confidence abstention, sensitivity perturbation, minimal What-If solver | `POST /internal/verdict`, `POST /internal/whatif` |
| **M12** | Critic & Guardrails | Claim-to-evidence verification, prompt-injection detection on fetched content & prompts, input validation rail, over-budget approval gate | `POST /internal/check` |
| **M13** | AgenticOps | Trace JSONL + SQL index, deterministic trace replay, budget caps, prompt/rubric version registry, evaluation harness, drift reporting, `/api/metrics` | `POST /internal/trace`, `replayRun()`, `runEvaluationHarness()` |
| **M14** | Platform & DevOps | Dockerfiles per module, `docker-compose.yml`, GitHub Actions PR gates, Jenkins delivery & nightly eval pipeline, Kubernetes manifests & NetworkPolicies | `.github/workflows/`, `Jenkinsfile`, `k8s/`, `services/` |
