# Canonical Data Schemas

All modules validate inputs and outputs against `src/server/schemas/contracts.ts`.

## 1. Idea Card (M6)
```json
{
  "id": "card_8f21",
  "name": "ExampleApp",
  "summary": "One line on what it does",
  "problem": "...",
  "customer": "...",
  "niche_tags": ["devtools"],
  "stage": "launched",
  "funding_usd": 1500000,
  "source": "hackernews",
  "url": "https://news.ycombinator.com/item?id=...",
  "published_at": "2026-03-02",
  "fetched_at": "2026-11-10",
  "text": "Cleaned text used for embeddings"
}
```

## 2. Student Profile (M2)
```json
{
  "user_id": "u_12",
  "skills": ["python", "react"],
  "hours_per_week": 10,
  "weeks_available": 12,
  "team_size": 2,
  "compute": "laptop",
  "goal": "portfolio",
  "interests": ["education"]
}
```

## 3. Evidence Item & Dimension Score (M6, M9, M10)
```json
{
  "evidence_id": "card_8f21#c0",
  "card_id": "card_8f21",
  "quote": "Export is slow for large repositories",
  "source": "hackernews",
  "url": "https://...",
  "retrieved_at": "2026-11-27T00:00:00.000Z"
}
```
```json
{
  "dimension": "demand_pain",
  "score": 3.5,
  "confidence": 0.7,
  "evidence_ids": ["card_8f21#c0", "card_77a1#c0"],
  "features": { "n_sources": 4, "trend_growth": 0.31 },
  "reason": "Four independent discussions cite slow exports [card_8f21#c0, card_77a1#c0].",
  "rubric_version": "demand_pain@v3",
  "model": "scorer-lora@v2"
}
```

## 4. Verdict & Trace Record (M11, M13)
Matches `Project_Guide.md` Section 2.3 exactly (`verdict`, `stability`, `score`, `confidence`, `gates`, `weights`, `thresholds`, `scores`, `weakest_dimension`, `what_would_make_go`, `sensitivity`, `versions`), and Trace Record includes `run_id`, `step_id`, `parent_step`, `agent`, `kind`, `tool`, `input`, `output`, `tokens_in`, `tokens_out`, `cost_usd`, `latency_ms`, `retries`, `model`, `cache_hit`, `error`, `ts`.
