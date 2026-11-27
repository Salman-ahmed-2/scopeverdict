# Issue 00: Project Foundation & Canonical JSON Schemas

## Metadata
- Issue ID: ISSUE-00
- Priority: P0 (Critical)
- Module: Core / Shared Contracts
- Suggested Branch: `chore/core/project-foundation`
- Dependencies: None
- Estimated Complexity: Medium

## Objective
Establish repository layout, canonical JSON schema validators (`src/server/schemas/contracts.ts`), versioned rubric definitions (`rubrics/`), verdict rule ConfigMap (`config/verdict-rules.json`), and prompt registry (`prompts/`).

## Context
`Project_Guide.md` Section 2 specifies that all modules exchange JSON and validate every input and output against shared schemas kept in the repository.

## Documentation to Read
- `docs/architecture/system-overview.md`
- `docs/technical/data-schemas.md`

## Detailed Implementation Instructions
1. Implement `src/server/schemas/contracts.ts` defining TypeScript interfaces and runtime validators for `IdeaCard`, `StudentProfile`, `EvidenceItem`, `DimensionScore`, `VerdictResult`, and `TraceRecord`.
2. Create `config/verdict-rules.json` with `T_go: 70`, `T_no: 50`, `floor: 1.5`, `min_confidence: 0.5`, and profile weights for `startup`, `portfolio`, and `course_project`.
3. Create versioned YAML/JSON rubric files under `rubrics/` for all 6 dimensions (`0-5` anchors + worked examples).

## Acceptance Criteria
- Every schema rejects malformed objects with explicit field-level errors.
- `config/verdict-rules.json` weights sum to 100 for every goal preset.

## Testing Requirements
- Unit tests verifying valid/invalid schema rejection in `src/server/schemas/contracts.test.ts`.

## AI AGENT EXECUTION INSTRUCTIONS
Read `docs/technical/data-schemas.md`, inspect existing files, implement schemas and configs without duplicating types, run unit tests with `npx --yes tsx --test`, and update `docs/reports/implementation-status.md`.
