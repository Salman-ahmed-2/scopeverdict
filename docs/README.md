# ScopeVerdict Documentation

This documentation describes the repository as it exists today. The project is
an academic prototype: the modular names (M1–M14) describe responsibilities in
one TypeScript application, not a fully connected microservice deployment.
Implementation notes call out where checked-in deployment or ML assets are
examples rather than a running production system.

## Start here

- [Project README](../README.md) — prerequisites, commands, environment options,
  feature summary, and repository map.
- [Development Guide](development-guide.md) — local startup, tests, persistence,
  environment configuration, and troubleshooting.
- [Known Limitations](reports/known-limitations.md) — important gaps and
  prototype constraints.
- [Implementation Status](reports/implementation-status.md) — source-backed
  summary of what runs in the current app.

## Architecture

- [System Overview](architecture/system-overview.md) — runtime topology,
  boundaries, data flow, and operational assumptions.
- [Module Responsibilities](architecture/module-responsibilities.md) — M1–M14
  mapping to files and implementation maturity.
- [Discover Workflow](architecture/discover-workflow.md) — idea generation,
  evidence lookup, debate, scoring, and persistence.
- [Validate Workflow](architecture/validate-workflow.md) — run lifecycle,
  clarification and approval pauses, evidence, scoring, and final verdict.
- [Deployment Architecture](architecture/deployment-architecture.md) — what
  Docker Compose, container builds, and Kubernetes manifests currently do and
  what remains unverified.

## Requirements and contracts

- [Functional Requirements](requirements/functional-requirements.md) — user
  capabilities and their current implementation status.
- [Requirements Traceability](requirements/requirements-traceability.md) —
  requirements mapped to real source files and existing tests.
- [API Reference](technical/api-reference.md) — implemented `/api` endpoints,
  authentication, request shapes, and run events.
- [Data Schemas](technical/data-schemas.md) — TypeScript contracts and sample
  payloads.
- [Database Design](technical/database-design.md) — PostgreSQL/SQLite schema,
  ownership, versioning, cache, traces, and migration limitations.

## Scoring and decisions

- [Verdict Calibration](ml/verdict-calibration.md) — configured weights,
  thresholds, gates, sensitivity analysis, scorer fallback behavior, and
  evaluation caveats.
- [ADR-001: Deterministic Verdict Engine](decisions/ADR-001.md)
- [ADR-002: Local Hybrid Retrieval](decisions/ADR-002.md)
- [ADR-003: Controlled External Fetching](decisions/ADR-003.md)
- [ADR-004: SQLite Locally, PostgreSQL for Deployments](decisions/ADR-004.md)

## Reports and working agreements

- [AI Usage Log](reports/ai-usage-log.md)
- [Contribution Table](reports/contribution-table.md)
- [Contributing and Git Workflow](../.github/CONTRIBUTING.md)

## How to keep these docs accurate

When behavior changes, update the closest contract or workflow page in the same
change. Prefer implementation paths and executable test references over
unverified claims. In particular:

- Treat values in configuration as defaults, not as evidence of production
  deployment.
- Distinguish the in-process application from the aspirational service topology.
- Label generated fixtures, synthetic training examples, and recorded benchmark
  results as such.
- Do not document an endpoint, environment variable, service connection, or
  test as implemented unless the current source path supports that statement.
