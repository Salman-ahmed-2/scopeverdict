# Issue 07: Parallel Validation Agents & Scoring Model (M9, M10)

## Metadata
- Issue ID: ISSUE-07
- Priority: P0 (Critical)
- Module: M9, M10
- Suggested Branch: `feature/m10/scoring-and-validators`
- Dependencies: ISSUE-04, ISSUE-06
- Estimated Complexity: High

## Objective
Implement M10 (`src/server/m10/scoringModel.ts`) with strict JSON schema validation, 1 retry on malformed JSON, local calibrated rubric scoring, and `@google/genai` (`gemini-4-hydrogen`) hosted fallback. Implement M9 (`src/server/m9/validationAgents.ts`) running 4 parallel scorers combining KB features with rubric scoring, abstaining when evidence IDs are empty.
