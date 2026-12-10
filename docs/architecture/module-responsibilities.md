# Module Responsibilities and Implementation Status

The M-numbering is a project organization scheme. In the current checkout,
modules M1–M13 are primarily folders/functions imported into one Express
process. M14 denotes the delivery assets. A module name or a container image
does not imply an independently deployed, network-connected service.

| Module | Responsibility in the current repository | Main source | Status / boundary |
|---|---|---|---|
| **M1 — UI and API gateway** | React workspace, Express routes, auth middleware, JSON validation, rate counter, SSE endpoint, static/dev frontend serving. | `server.ts`, `src/App.tsx`, `src/components/` | Integrated as one web application. |
| **M2 — Auth, profile, persistence** | Password hashing, signed session tokens, demo account, profile validation and update, idea/version/verdict persistence. | `src/server/m2/authService.ts`, `profileService.ts` | Uses SQLite and Node crypto. Not a distributed identity or DB adapter. |
| **M3 — Orchestrator** | Starts Discover/Validate runs; persists status/events; handles clarifying question and approval resumes. | `src/server/m3/orchestrator.ts`, `src/server/m3/workflowQueue.ts`, `services/orchestrator/server.ts` | PostgreSQL uses a shared leased queue and cross-process event polling; SQLite development executes in-process. |
| **M4 — Scouts** | Hacker News Algolia, GitHub repository, and Stack Exchange (Stack Overflow) API fetches through the configured M5 client; creates offline snapshot cards when live data is unavailable. | `src/server/m4/scouts.ts`, `src/server/m5/toolServiceClient.ts` | Uses the authenticated tools service when `TOOLS_SERVICE_URL` is configured; otherwise uses M5 in-process. YC uses the snapshot fallback. |
| **M5 — Controlled fetch** | URL scheme/host checks, public IPv4 DNS pinning, robots rules, response byte limits, per-host rate count, shared TTL caches, redirect validation, sanitization and telemetry. | `src/server/m5/toolLayer.ts`, `services/tools/server.ts` | Authenticated internal HTTP API on port 8002; called by gateway and orchestrator when configured. The in-process robots parser implements core Allow/Disallow behavior, not non-standard extensions. |
| **M6 / M6i — Knowledge base and ingestion** | Deterministic local seed, card/chunk persistence, de-duplication, hashed vector generation, lexical/vector ranking and RRF; evidence output. | `src/server/m6/ingestion.ts`, `knowledgeBase.ts`, `services/kb/server.ts` | Internal search API is available on port 8003 and reads SQLite; seed records include synthetic fixture data and example URLs. The gateway still performs retrieval in-process. |
| **M7 — Niche summaries** | Reads niche metadata and monthly stats, filters by name, exposes stored gaps and trend labels. | `src/server/m7/nicheAnalyst.ts` | Seeded trend values are rules/fixtures, not a live forecasting model. |
| **M8 — Idea drafting / debate** | Builds four template-based candidate drafts from profile and retrieved evidence; logs two debate rounds; drops an oversized draft when the cited objection is supported. | `src/server/m8/ideaGenerator.ts` | Deterministic TypeScript logic, not autonomous LLM agents or a three-round debate. |
| **M9 — Validation scorers** | Calculates features for six dimensions and calls six scoring tasks concurrently. | `src/server/m9/validationAgents.ts` | Names are agent-style roles; the feature calculations are heuristics. |
| **M10 — Scoring integration** | Loads rubric anchors, validates score schema, supports optional `SCORER_URL` and Gemini calls, abstains on evidence-dependent dimensions with no evidence. | `src/server/m10/scoringModel.ts` | Default path uses suggested local scores; no fine-tuned model weights are bundled. |
| **M10t — Fine-tuning experiment** | Validates supplied evidence-backed labels and builds separated training/evaluation JSONL, provides a QLoRA training script and a fixed-score API example. | `jobs/finetune/`, `eval/finetune/` | Not part of default application startup; the builder does not create or verify labels, and benchmark claims remain unverified. |
| **M11 — Verdict engine** | Applies hard gates, goal weights, score thresholds, confidence abstention, 14 perturbation checks and What-If suggestions. | `src/server/m11/verdictEngine.ts`, `services/verdict/server.ts` | Deterministic authenticated HTTP service in Compose/Kubernetes; local development keeps an in-process path. |
| **M12 — Critic and guardrails** | Regex text sanitization, cited-ID checks, lexical fallback matching, risk clarification trigger and budget-approval calculation. | `src/server/m12/criticGuardrails.ts` | Narrow heuristics; not a general semantic critic or complete injection defense. |
| **M13 — AgenticOps** | SQL trace records/index, legacy JSONL read fallback, trace replay, aggregate metrics, drift report and labelled-data evaluation. | `src/server/m13/agenticOps.ts`, `services/agentops/server.ts` | Internal metrics/drift/trace API is available on port 8007. Replay annotates existing trace steps; it does not rerun original tools or models. |
| **M14 — Platform and delivery** | Dockerfiles, Compose, Kubernetes YAML, GitHub Actions, Jenkins and smoke/evaluation scripts. | `services/`, `docker-compose.yml`, `k8s/`, `.github/workflows/`, `Jenkinsfile` | Kubernetes defines seven application workloads. M11 and M5 service clients can be configured; M3, M6 and M13 APIs remain separately callable boundaries. Full distributed workflow behavior is incomplete. |

## Important collaborations

- M1 calls M2 for user/profile/idea operations and M3 for long-running
  workflows.
- M3 calls M8 and M6 for Discover, and M6, M9/M10, and M11 for Validate.
- M4 calls the M5 fetch helper; successful fetched cards can be passed through
  M6 ingestion.
- M9 supplies six dimension scores and evidence counts to M11.
- M11 reads rules from `config/verdict-rules.json`; it does not call an LLM.
  Compose/Kubernetes gateway workflows call the standalone verdict service;
  the M3, M5, M6, and M13 service APIs are not yet used by gateway routes.
- M13 receives trace events from the in-process M3 workflow, summarizes SQL
  state, and exposes operational endpoints through M1 and its separate API.

## Naming versus current implementation

The module labels originated as design boundaries. Several older design notes
describe functionality beyond the current code (for example: a networked
orchestrator service, distributed Redis cache, 4 scorers, trained LoRA runtime,
or three-round debate). This table intentionally describes source behavior.
For deployability limits, see [Deployment Architecture](deployment-architecture.md)
and [Known Limitations](../reports/known-limitations.md).
