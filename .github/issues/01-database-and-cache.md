# Issue 01: Database Schema, Migrations & TTL Cache (M2)

## Metadata
- Issue ID: ISSUE-01
- Priority: P0 (Critical)
- Module: M2 Profile, Session & Cache
- Suggested Branch: `feature/m2/database-and-cache`
- Dependencies: ISSUE-00
- Estimated Complexity: Medium

## Objective
Implement relational SQL persistence (`users`, `profiles`, `ideas`, `idea_versions`, `verdicts`, `dimension_scores`, `approvals`, `traces_index`, `conversations`, `cards`, `card_sources`, `chunks`, `niches`, `niche_stats`, `ingestion_runs`) and a Redis-compatible TTL cache keyed by `profile_hash` and `rubric_version`.

## Documentation to Read
- `docs/technical/database-design.md`
- `docs/decisions/ADR-004.md`

## Detailed Implementation Instructions
1. Author `migrations/001_initial.sql` (Postgres-compatible DDL).
2. Implement `src/server/db/database.ts` using Node's `node:sqlite` (`DatabaseSync`) with parameterized queries and idempotent startup migration.
3. Implement `src/server/cache/cache.ts` supporting TTL expiration, hit/miss counters, and key generation including `profile_hash` + `rubric_version`.

## Acceptance Criteria
- All 15 tables initialize idempotently on server boot.
- Cache invalidates automatically when profile or rubric version changes.

## Testing Requirements
- Unit tests for cache TTL, hit/miss tracking, and profile/rubric version key isolation.
