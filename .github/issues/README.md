# GitHub Issue Backlog & Dependency Map

| Order | Issue File | Module | Branch | Dependencies |
|---|---|---|---|---|
| 00 | `00-project-foundation.md` | Core | `chore/core/project-foundation` | None |
| 01 | `01-database-and-cache.md` | M2 | `feature/m2/database-and-cache` | 00 |
| 02 | `02-authentication-and-profile.md` | M1, M2 | `feature/m2/auth-and-profile` | 01 |
| 03 | `03-tool-layer-and-scouts.md` | M4, M5 | `feature/m5/tool-layer-and-scouts` | 00 |
| 04 | `04-knowledge-base-and-ingestion.md` | M6, M6i | `feature/m6/hybrid-rag-ingestion` | 01, 03 |
| 05 | `05-niche-and-trend-analyst.md` | M7 | `feature/m7/niche-trend-analyst` | 04 |
| 06 | `06-verdict-engine.md` | M11 | `feature/m11/deterministic-verdict-engine` | 00 |
| 07 | `07-scoring-model-and-validators.md` | M9, M10 | `feature/m10/scoring-and-validators` | 04, 06 |
| 08 | `08-idea-generator-and-critic.md` | M8, M12 | `feature/m8/ideation-debate-and-critic` | 04, 05, 06 |
| 09 | `09-orchestrator-and-agenticops.md` | M3, M13 | `feature/m3/orchestrator-and-agenticops` | 02, 07, 08 |
| 10 | `10-frontend-and-verdict-card.md` | M1 | `feature/m1/frontend-workspace` | 02, 09 |
| 11 | `11-finetune-and-eval-pipeline.md` | M10t, M13 | `feature/m10t/qlora-and-eval` | 04, 07 |
| 12 | `12-docker-k8s-and-cicd.md` | M14 | `devops/k8s-and-cicd` | 09, 10 |
