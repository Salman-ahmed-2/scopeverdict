# Issue 06: Deterministic Verdict Engine (M11)

## Metadata
- Issue ID: ISSUE-06
- Priority: P0 (Critical)
- Module: M11
- Suggested Branch: `feature/m11/deterministic-verdict-engine`
- Dependencies: ISSUE-00
- Estimated Complexity: High

## Objective
Implement `src/server/m11/verdictEngine.ts` in pure deterministic TypeScript (zero LLM calls): 4 hard gates, goal-based weighted scoring, threshold & floor rules, confidence abstention (`< 0.50`), sensitivity check (`+/- 20%` weight & `+/- 1` weakest score), Challenge adjustment, and What-If counterfactual solver.

## Acceptance Criteria
- Worked example in `Project.md` §5.4 produces exact score `70.5`, `GO`, `BORDERLINE`, and `what_would_make_go` raising Competition `2.0 -> 3.0` yields `73.5` `STABLE` `GO`.
- Unit tests cover every hard gate, boundary threshold, floor breach, and sensitivity flip.
