# ScopeVerdict Documentation Index

**Project:** Idea Generator with Go / No-Go (NUCES CS4032 Software Construction & Development)  
**Status:** Active Development — Documentation-First Architecture

---

## Documentation Map

### Architecture (`docs/architecture/`)
- [System Overview](architecture/system-overview.md) — High-level M1–M14 topology, trust boundaries, and runtime architecture.
- [Module Responsibilities](architecture/module-responsibilities.md) — Contracts and boundaries for M1 through M14, M6i, and M10t.
- [Discover Workflow](architecture/discover-workflow.md) — End-to-end Discover pipeline and 3-round Skeptic/Critic debate loop.
- [Validate Workflow](architecture/validate-workflow.md) — End-to-end Validate pipeline, parallel scoring, and deterministic M11 decision flow.
- [Deployment Architecture](architecture/deployment-architecture.md) — Kubernetes `idea-validator` namespace topology, NetworkPolicy, and CI/CD flow.

### Requirements (`docs/requirements/`)
- [Functional Requirements](requirements/functional-requirements.md) — U1–U10 user capabilities and module-level functional guarantees.
- [Requirements Traceability](requirements/requirements-traceability.md) — Requirement -> Module -> Issue -> Implementation -> Tests -> Docs matrix.

### Technical Specifications (`docs/technical/`)
- [Database Design](technical/database-design.md) — Relational schema (`users`, `profiles`, `ideas`, `idea_versions`, `verdicts`, `dimension_scores`, `cards`, `chunks`, `traces_index`).
- [API Reference](technical/api-reference.md) — Public M1 REST + SSE endpoints and internal M5/M6/M10/M11/M12/M13 contracts.
- [Data Schemas](technical/data-schemas.md) — Canonical JSON contracts for Idea Card, Student Profile, Evidence Item, Dimension Score, Verdict, and Trace Record.

### Modules (`docs/modules/`)
Detailed design specifications for M1–M14, M6i, and M10t.

### Decisions (`docs/decisions/`)
- [ADR-001: Deterministic Verdict Engine (M11) Without LLM Decision-Making](decisions/ADR-001.md)
- [ADR-002: Hybrid BM25 + Vector Search with RRF Reranking (M6)](decisions/ADR-002.md)
- [ADR-003: Single Controlled Egress via M5 Tool Layer & Injection Sanitizer](decisions/ADR-003.md)
- [ADR-004: Dual-Target Persistence (SQLite Local Preview + Postgres K8s Migration Parity)](decisions/ADR-004.md)

### ML, DevOps, Testing & Reports
- `docs/ml/` — Dataset preparation, QLoRA fine-tuning pipeline, evaluation metrics, rubrics, and verdict calibration.
- `docs/devops/` — Dockerfiles, Kubernetes manifests, NetworkPolicy verification, GitHub Actions, and Jenkins delivery pipeline.
- `docs/reports/` — Live [Implementation Status](reports/implementation-status.md), [AI Usage Log](reports/ai-usage-log.md), [Contribution Table](reports/contribution-table.md), and [Known Limitations](reports/known-limitations.md).
