# Discover Workflow Architecture

## 1. Sequence Flow

```mermaid
sequenceDiagram
    participant U as Student (M1)
    participant O as Orchestrator (M3)
    participant N as Niche Analyst (M7)
    participant KB as Knowledge Base (M6)
    participant G as Idea Generator (M8)
    participant C as Critic (M12)
    participant V as Validators + Verdict (M9-M11)
    participant Ops as AgenticOps (M13)

    U->>O: POST /api/discover (nicheWish, profile)
    O->>N: Analyze matching niches & gaps
    N->>KB: Retrieve niche stats & complaints
    KB-->>N: Niche trends + gap card_ids
    N-->>O: Ranked niche gaps
    loop Up to 3 Debate Rounds (budget checked)
        O->>G: Ideator proposes ideas citing gap evidence
        O->>G: Gap Analyst enriches with complaint quotes
        O->>G: Skeptic argues against weak ideas
        O->>C: Verify Skeptic objections against M6 evidence
        C-->>O: Verified objections (drop defeated ideas)
    end
    O->>V: Run Validate pipeline on surviving ideas
    V-->>O: Ranked Verdict Cards
    O->>Ops: Persist trace records & cost summary
    O-->>U: SSE run_complete + ranked ideas
```

## 2. Debate & Pruning Rules
- Maximum debate rounds: `3` (enforced by M3).
- Every proposed idea must reference at least 2 valid `card_id`s from M6/M7.
- Skeptic objections without matching `evidence_id`s are discarded by M12 Critic.
- Ideas receiving >= 2 critic-verified fatal objections are eliminated before M9 validation to conserve token and latency budgets.
