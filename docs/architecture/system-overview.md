# System Overview — ScopeVerdict (Idea Generator with Go / No-Go)

## 1. Purpose
ScopeVerdict helps university students and builders discover, evaluate, and stress-test software and startup project ideas against real public market evidence and their personal constraints (skills, weekly hours, project duration, team size, compute budget, and goal).

## 2. Core Architectural Invariants
1. **Deterministic Verdict Rule (`M11`)**: LLMs never decide `GO`, `PIVOT`, `NO-GO`, or `INSUFFICIENT_EVIDENCE`. Models only produce structured dimension scores citing verified `evidence_id`s. Code computes hard gates, weighted scores, confidence, sensitivity flips, and minimal `what_would_make_go` changes.
2. **Controlled Egress (`M5`)**: Only the Tool Layer (`M5`) can perform outbound HTTP requests, enforcing a strict domain allow-list, SSRF IP filtering, `robots.txt`, rate limits, response caching, and prompt-injection sanitization.
3. **Evidence Integrity (`M6`, `M12`)**: Every claim and score must reference existing `card_id#chunk` identifiers stored in `M6`. Unsupported claims or unverified objections are rejected by the Critic (`M12`).
4. **Full Observability & Budgets (`M13`)**: Every agent, tool, and model step writes a structured trace record under a shared `run_id`. Token, cost, step, and page caps trigger user approval gates (`M12`) before overspending.

## 3. High-Level Topology

```mermaid
flowchart TB
    User["Student Browser (React SPA)"] -->|HTTPS / SSE| M1["M1: Web UI + API Gateway"]
    M1 --> M2["M2: Profile, Session & Cache (DB + TTL Cache)"]
    M1 --> M3["M3: Orchestrator (Discover & Validate State Machines)"]

    M3 --> M12["M12: Critic & Guardrails (Claim Check, Injection Filter, Budget Gate)"]
    M3 --> M7["M7: Niche & Trend Analyst"]
    M3 --> M8["M8: Idea Generator (Ideator, Gap Analyst, Skeptic)"]
    M3 --> M9["M9: Validation Agents (4 Parallel Scorers)"]
    M3 --> M11["M11: Deterministic Verdict Engine"]

    M9 --> M10["M10: Scoring Model (Fine-Tuned 1.5B + Gemini Fallback)"]
    M7 --> M6["M6: Knowledge Base (Hybrid BM25 + Vector + Rerank)"]
    M8 --> M6
    M9 --> M6
    M12 --> M6

    M4["M4: Scout Agents (HN, GitHub, YC)"] --> M5["M5: Tool Layer (Allow-list, Rate Limit, Sanitizer)"]
    M6i["M6i: Ingestion Pipeline"] --> M6
    M4 --> M6i

    M3 -.-> M13["M13: AgenticOps (Traces, Replay, Budgets, Eval, Drift)"]
    M9 -.-> M13
    M11 -.-> M13
    M12 -.-> M13
```

## 4. Runtime Modes
- **Unified Full-Stack Preview (Port 3000)**: `server.ts` serves the Express API gateway (`/api/*`) and React SPA with modular backend packages (`src/server/m2` through `src/server/m13`) backed by SQLite (`node:sqlite`) and an in-memory Redis-compatible TTL cache.
- **Distributed Kubernetes Microservices (`k8s/`, `services/`)**: Independently containerized services (`gateway`, `orchestrator`, `tools`, `kb`, `scorer`, `verdict`, `agentops`) communicating over Kubernetes ClusterIP DNS inside the `idea-validator` namespace, with Postgres + Redis StatefulSets and strict `NetworkPolicy` isolation.
