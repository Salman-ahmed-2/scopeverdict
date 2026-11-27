# Issue 09: Orchestrator State Machine & AgenticOps (M3, M13)

## Metadata
- Issue ID: ISSUE-09
- Priority: P0 (Critical)
- Module: M3, M13
- Suggested Branch: `feature/m3/orchestrator-and-agenticops`
- Dependencies: ISSUE-02, ISSUE-07, ISSUE-08
- Estimated Complexity: High

## Objective
Implement M3 (`src/server/m3/orchestrator.ts`) running Discover and Validate state machines with live SSE progress, clarifying question pause/resume, budget approval gate pause/resume, and step retries/timeouts. Implement M13 (`src/server/m13/agenticOps.ts`) for JSONL trace logging, deterministic replay, drift monitoring, and labelled evaluation harness.
