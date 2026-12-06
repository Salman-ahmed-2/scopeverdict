# Requirements Traceability

This matrix points to files and tests that exist in the current checkout. A
source path is evidence of implementation, not proof that the full user
acceptance condition is production-ready. “Test coverage” lists focused tests
that execute; UI and multi-route integration coverage is currently limited.

| Requirement | Main implementation | UI | Focused tests / verification | Notes |
|---|---|---|---|---|
| **U1 Auth and profile** | `src/server/m2/authService.ts`, `src/server/m2/profileService.ts`, `src/server/schemas/contracts.ts`, `server.ts` | `src/components/AuthScreen.tsx`, `src/components/ProfileView.tsx` | No dedicated M2 tests are currently checked in. `npm run lint` and API/manual verification cover only part of the contract. | SQLite-backed local accounts; token secret must be configured for continuity across restarts. |
| **U2 Discover** | `src/server/m3/orchestrator.ts`, `src/server/m8/ideaGenerator.ts`, `src/server/m6/knowledgeBase.ts`, `src/server/m9/validationAgents.ts`, `src/server/m11/verdictEngine.ts` | `src/components/DiscoverView.tsx` | No dedicated M3/M8 workflow test in the current tree. | The candidate generator/debate is deterministic template logic; see [Discover Workflow](../architecture/discover-workflow.md). |
| **U3 Live progress** | `server.ts` (`/api/runs/:id`, `/events`), `src/server/m3/orchestrator.ts`, `src/server/m3/workflowQueue.ts` | `src/components/LiveRunStream.tsx` | SQLite lifecycle tests exist; PostgreSQL worker claims are exercised by the DB integration check; no dedicated SSE integration test. | PostgreSQL persists queue state and events for cross-process workers; SQLite execution remains local. |
| **U4 Budget approval** | `src/server/m3/orchestrator.ts`, `src/server/m12/criticGuardrails.ts`, `server.ts` (`/approve`) | `src/components/ValidateView.tsx`, `src/components/LiveRunStream.tsx` | `src/server/m12/criticGuardrails.test.ts` | Tests cover budget comparison/guardrail helpers, not the complete browser-to-DB approval journey. |
| **U5 Validate and clarification** | `src/server/schemas/contracts.ts`, `src/server/m3/orchestrator.ts`, `server.ts` (`/api/validate`, `/answer`) | `src/components/ValidateView.tsx` | `src/server/m11/verdictEngine.test.ts` exercises M11 input outcomes; no dedicated route/workflow integration test. | Clarification conditions and skip flag are documented in the [Validate Workflow](../architecture/validate-workflow.md). |
| **U6 Explainable verdict** | `src/server/m9/validationAgents.ts`, `src/server/m10/scoringModel.ts`, `src/server/m11/verdictEngine.ts` | `src/components/VerdictCardView.tsx`, `src/components/VerdictBadge.tsx` | `src/server/m11/verdictEngine.test.ts` | Deterministic verdict and edge behavior are tested; real-world scoring validity is not established by unit tests. |
| **U7 What-If and versions** | `src/server/m11/verdictEngine.ts`, `src/server/m2/profileService.ts`, `server.ts` (`/whatif`) | `src/components/VerdictCardView.tsx` | M11 tests cover counterfactual suggestions; no dedicated `/whatif` route persistence test. | The endpoint saves a new version; hours adjustments rerun the six scorer tasks. |
| **U8 Challenge** | `src/server/m12/criticGuardrails.ts`, `src/server/m11/verdictEngine.ts`, `server.ts` (`/challenge`) | `src/components/VerdictCardView.tsx` | `src/server/m12/criticGuardrails.test.ts`, `src/server/m11/verdictEngine.test.ts` | Tests cover helper behavior; route-level versioning and evidence ownership are not fully tested. |
| **U9 History and compare** | `src/server/m2/profileService.ts`, `server.ts` (`/ideas`, `/versions`, `/compare`) | `src/components/CompareView.tsx` | No dedicated M2/API/UI test currently checked in. | Data access filters by user in M2. |
| **U10 Evidence insufficiency** | `src/server/m6/knowledgeBase.ts`, `src/server/m9/validationAgents.ts`, `src/server/m11/verdictEngine.ts` | `src/components/VerdictCardView.tsx` | M6 retrieval test and M11 hard-gate/confidence tests | Synthetic records and heuristic scoring constrain how the output should be interpreted. |
| **Retrieval and ingestion** | `src/server/m6/ingestion.ts`, `src/server/m6/knowledgeBase.ts` | `src/components/KnowledgeBaseView.tsx` | `src/server/m6/knowledgeBase.test.ts` | Test asserts at least 1,500 cards and Recall@5 >= 0.75 on 20 local queries; it does not validate live data quality. |
| **Controlled fetch and sanitization** | `src/server/m5/toolLayer.ts`, `src/server/m4/scouts.ts` | — | `src/server/m5/toolLayer.test.ts` | M5 uses allow-list and regex checks; limits and known gaps are in ADR-003. |
| **Operational metrics and replay** | `src/server/m13/agenticOps.ts`, `server.ts` (`/api/ops/*`) | `src/components/AgenticOpsView.tsx` | `src/server/m13/agenticOps.test.ts` | Replay presents recorded steps with adjusted telemetry; it does not re-execute external calls. |
| **Build and delivery** | `.github/workflows/pr-checks.yml`, `services/`, `docker-compose.yml`, `k8s/`, `Jenkinsfile` | — | CI typecheck/build/tests, image build/security scan, YAML parse | CI validates artifacts; it does not prove cluster connectivity or DB/cache integration. |

## Test inventory

The current test files are:

- `src/server/m5/toolLayer.test.ts`
- `src/server/m6/knowledgeBase.test.ts`
- `src/server/m11/verdictEngine.test.ts`
- `src/server/m12/criticGuardrails.test.ts`
- `src/server/m13/agenticOps.test.ts`

`npm run lint` runs the TypeScript compiler without emitting output.
`npm test` invokes Node's test runner through `tsx`. The GitHub Actions workflow
uses explicit selections for focused tests and separately builds the frontend
and service images.

## Change checklist

When modifying a requirement, update its implementation row and relevant
contract/workflow page. Add a focused automated test when a change introduces
new behavior or fixes a bug; do not mark behavior as complete solely because a
deployment manifest or design file mentions it.
