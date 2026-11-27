# Validate Workflow Architecture

## 1. Sequence Flow

```mermaid
sequenceDiagram
    participant U as Student (M1)
    participant O as Orchestrator (M3)
    participant C as Critic & Guardrails (M12)
    participant KB as Knowledge Base (M6)
    participant S as 4 Parallel Scorers (M9+M10)
    participant VE as Verdict Engine (M11)
    participant Ops as AgenticOps (M13)

    U->>O: POST /api/validate (idea, deepSearch)
    O->>C: Screen input for injection & compute budget
    alt Clarifying question changes gate/feasibility
        O-->>U: SSE question_required
        U->>O: POST /api/runs/:id/answer
    end
    alt Deep search exceeds run budget
        O-->>U: SSE approval_required (states estimated cost)
        U->>O: POST /api/runs/:id/approve
    end
    O->>KB: Hybrid search (BM25 + vector + rerank)
    KB-->>O: Ranked evidence items + card_ids
    par Parallel Dimension Scoring
        O->>S: Score Demand & Pain
        O->>S: Score Competition & Differentiation
        O->>S: Score Feasibility (hours, skills, compute)
        O->>S: Score Risk & Learning Value
    end
    O->>VE: Compute deterministic gates, score, sensitivity, what-if
    VE-->>O: Verdict JSON
    O->>C: Skeptic challenge + Critic verification
    O->>Ops: Record full trace + metrics
    O-->>U: SSE run_complete + Verdict Card
```

## 2. Deterministic Verdict Rules (M11)
1. **Hard Gates** (checked before weighted score):
   - `evidence`: `n_sources >= 3` and `n_platforms >= 2` -> else `INSUFFICIENT_EVIDENCE`
   - `feasibility`: `estimated_hours <= student_total_hours * 1.1` -> else `NO-GO`
   - `risk`: `risk_blocker === null` -> else `NO-GO`
   - `duplicate`: `!exact_clone || differentiation >= 3.0` -> else `NO-GO`
2. **Weighted Score** (`0–100`): `(sum(weight_i * score_i)) / 5`, where `sum(weights) === 100`.
3. **Confidence Gate**: `0.7 * mean(dimension_confidences) + 0.3 * min(1, n_sources / 5)`. If `< 0.50`, return `INSUFFICIENT_EVIDENCE`.
4. **Thresholds**: `score >= T_go (70)` and first 5 dimensions `>= floor (1.5)` -> `GO`; `score >= T_no (50)` or floor breach -> `PIVOT`; `score < 50` -> `NO-GO`.
5. **Sensitivity**: Perturb each weight `+/- 20%` (redistributed proportionally) and lowest-confidence score `+/- 1.0`. Any flip marks `stability = "BORDERLINE"`.
