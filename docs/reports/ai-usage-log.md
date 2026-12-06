# AI Usage Log

This is a repository-maintained activity log. Historical entries record the
project's own notes; they are not independent verification of the associated
implementation or reported benchmark figures.

| Date | Tool / activity | Requested work | Changes or verification recorded | Notes |
|---|---|---|---|---|
| 2026-11-27 | AI Coding Engine (historical entry) | Architecture and documentation setup | Project log reports an architecture review and initial docs/backlog authoring. | Historical project entry; implementation claims were not reproduced by this documentation pass. |
| 2026-11-27 | AI Coding Engine (historical entry) | M11 verdict engine and tests | Project log reports rule-engine and worked-example verification. | See current source-backed test coverage in [Implementation Status](implementation-status.md). |
| 2026-11-27 | AI Coding Engine (historical entry) | Hybrid retrieval and M5 sanitizer | Project log reports retrieval/sanitization tuning. | M6/M5 behavior and limitations are described in ADR-002 and ADR-003. |
| 2026-12-01 | AI assistant (repository documentation review) | Read the repository and create detailed, source-verified documentation on a separate branch. | Expanded onboarding, development, architecture, workflows, API/schema, requirements, scoring, deployment, decision records, status, and limitations; corrected claims that did not match current source. Ran `npm run lint`, `npm test` (12 passing), and `npm run build` successfully after installing dependencies with `--legacy-peer-deps`. | Documentation-only changes; no source behavior changed. Build reported a non-blocking Vite config warning. Standard `npm install` failed on an existing peer conflict; no lockfile was committed at that time; the repository tracks one now. |
| 2026-12-06 | AI assistant (submission preparation) | Prepare the report and evidence checklist from repository artifacts. | Recomputed baseline/tuned verdict matrices from the 12-item labelled fixture; measured retrieval against the current local fixture database and 20-query test set; drafted the report and screenshot checklist; corrected stale package-lock and M5 redirect statements. | Benchmark and corpus figures are explicitly qualified as fixture/recorded evidence. No external CI, Jenkins, Kubernetes, team identity, signature, or contribution claims were invented. Focused tests changed the tracked SQLite WAL/SHM sidecars while the local app process was active; these were left untouched to avoid disrupting its database. The test trace fixture was restored. |

## Usage and review expectations

- Treat model-generated analysis as a draft until checked against source,
  configuration, tests, and reproducible commands.
- Do not add credentials, private user data, or model weights to this log.
- Distinguish generated seed/evaluation fixtures from independently collected
  evidence.
- Record failures and validation workarounds as well as successful checks.
