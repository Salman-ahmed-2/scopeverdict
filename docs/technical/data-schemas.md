# Data Schemas and Contracts

The canonical TypeScript contracts and lightweight runtime validators are in
`src/server/schemas/contracts.ts`. The API primarily uses JSON objects; idea
payloads, verdicts, profiles' arrays, and evidence are also serialized into
SQLite text columns.

## Core names

```ts
type DimensionName =
  | 'demand_pain'
  | 'competition'
  | 'differentiation'
  | 'feasibility'
  | 'risk'
  | 'learning';

type GoalType = 'startup' | 'portfolio' | 'course_project';
type ComputeType = 'laptop' | 'free_gpu' | 'paid';
type VerdictType = 'GO' | 'PIVOT' | 'NO-GO' | 'INSUFFICIENT_EVIDENCE';
type StabilityType = 'STABLE' | 'BORDERLINE';
type GateStatus = 'pass' | 'fail';
```

## Knowledge-base card

```json
{
  "id": "card_example_01",
  "name": "Example tool",
  "summary": "Short description of the record.",
  "problem": "A workflow problem described by the record.",
  "customer": "Developers",
  "niche_tags": ["devtools"],
  "stage": "launched",
  "funding_usd": 0,
  "source": "hackernews",
  "url": "https://news.ycombinator.com/item?id=123",
  "published_at": "2026-03-02",
  "fetched_at": "2026-11-20",
  "text": "Text used to construct the knowledge-base chunk."
}
```

The card contract calls its short description `summary`; SQLite stores it in
the `cards.one_liner` column. Each currently ingested card receives one chunk
with ID `<card_id>#c0`; the schema permits other chunk IDs, but the ingestion
path does not split a card into multiple chunks.

## Student profile

```json
{
  "user_id": "u_example",
  "skills": ["python", "react"],
  "hours_per_week": 10,
  "weeks_available": 12,
  "team_size": 2,
  "compute": "laptop",
  "goal": "portfolio",
  "interests": ["devtools"]
}
```

`validateStudentProfile(input)` requires an object, at least one normalized
skill, hours per week 1–80, weeks 1–104, team size 1–12, a recognized compute
type, and a recognized goal. It normalizes skills/interests to lowercase and
uses `["devtools"]` when interests are empty. The returned validator value omits
`user_id`; M2 attaches the authenticated user's ID and a computed profile hash.

## Retrieved evidence

```json
{
  "evidence_id": "card_example_01#c0",
  "card_id": "card_example_01",
  "card_name": "Example tool",
  "quote": "A truncated quote from the retrieved chunk.",
  "source": "hackernews",
  "url": "https://news.ycombinator.com/item?id=123",
  "niche": "devtools",
  "retrieved_at": "2026-11-20T12:00:00.000Z",
  "score": 0.0412
}
```

In the TypeScript interface `card_name`, `niche`, and `score` are optional.
Evidence IDs identify chunks; each item also carries its parent card ID so
source counts can de-duplicate cards.

## Dimension score

```json
{
  "dimension": "demand_pain",
  "score": 3.5,
  "confidence": 0.7,
  "evidence_ids": ["card_example_01#c0"],
  "features": { "n_sources": 3, "trend_growth": 0.28 },
  "reason": "The retrieved records describe recurring user pain.",
  "rubric_version": "demand_pain@v3",
  "model": "scorer-lora@v2"
}
```

`validateDimensionScore()` checks that the dimension is recognized, score is
within 0–5, confidence is within 0–1, `evidence_ids` is an array, and reason
contains at least five non-whitespace characters. It rounds score to one
decimal and confidence to two. Missing features default to `{}`; missing rubric
and model names receive defaults. This validator does not independently verify
that evidence IDs belong to the supplied evidence; callers must enforce that
where needed.

## Verdict result

The verdict contract contains:

```ts
interface VerdictResult {
  idea_id: string;
  version: number;
  run_id: string;
  verdict: VerdictType;
  stability: StabilityType;
  score: number; // weighted score on a 0–100 scale
  confidence: number;
  gates: {
    evidence: GateStatus;
    feasibility: GateStatus;
    risk: GateStatus;
    duplicate: GateStatus;
  };
  gate_reasons: Record<'evidence' | 'feasibility' | 'risk' | 'duplicate', string>;
  weights: Record<DimensionName, number>;
  thresholds: { T_go: number; T_no: number; floor: number };
  scores: DimensionScore[];
  weakest_dimension: DimensionName;
  what_would_make_go: WhatIfSuggestion[];
  sensitivity: { runs: number; flipped: number; details: string[] };
  versions: { engine: string; rubrics: string; profile_weights: string };
}
```

`score` is the weighted mean of dimension scores scaled by 20; the score
dimensions themselves remain on a 0–5 scale. `WhatIfSuggestion` can target one
of the six dimensions or `hours`, and includes the resulting score/verdict/
stability estimate.

## Trace record

```json
{
  "run_id": "run_ab12cd34",
  "step_id": 1,
  "parent_step": null,
  "agent": "knowledge_base",
  "kind": "tool_call",
  "tool": "hybrid_search",
  "input": "search text",
  "output": "Retrieved 5 evidence items",
  "tokens_in": 0,
  "tokens_out": 0,
  "cost_usd": 0,
  "latency_ms": 14,
  "retries": 0,
  "model": "hybrid-rrf-v1",
  "cache_hit": false,
  "error": null,
  "ts": "2026-11-20T12:00:00.000Z"
}
```

Trace records are persisted as JSON payloads in the SQL `trace_records` table;
they include text inputs and outputs, so trace rows should be treated as
potentially sensitive application data. Older JSONL trace files are supported
as a local-only read fallback.

## Idea request validation

`validateIdeaInput()` accepts the fields `title`, `summary`, `problem`,
`customer`, `nicheTags`, `estimatedHours`, `deepSearch`, and `riskNotes`.
It normalizes strings and niche tags, applies defaults, and returns a typed
value or a single validation error. The `/api/validate` route separately reads
`skipClarify`; it is not part of the normalized idea value.

Use the validators as request-shape checks, not as evidence authenticity,
authorization, business-rule, or prompt-injection guarantees. Route-level
ownership checks and workflow checks remain separate.
