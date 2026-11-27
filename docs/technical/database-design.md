# Database Design (M2 & M6)

## 1. Entity Relationship Diagram

```mermaid
erDiagram
    users ||--|| profiles : has
    users ||--o{ ideas : owns
    ideas ||--o{ idea_versions : tracks
    idea_versions ||--o{ verdicts : produces
    verdicts ||--o{ dimension_scores : contains
    ideas ||--o{ conversations : stores
    traces_index ||--o{ approvals : gates
    niches ||--o{ niche_stats : aggregates
    cards ||--o{ card_sources : cited_from
    cards ||--o{ chunks : split_into
```

## 2. Application Tables (M2)
- `users (id, email, hash, created_at)`
- `profiles (user_id, skills, hours_per_week, weeks_available, team_size, compute, goal, interests, updated_at)`
- `ideas (id, user_id, title, source, created_at)`
- `idea_versions (id, idea_id, version, text_json, created_at)`
- `verdicts (id, version_id, run_id, verdict, stability, score, confidence, payload_json, created_at)`
- `dimension_scores (id, verdict_id, dimension, score, confidence, evidence_json, reason)`
- `approvals (id, run_id, action, estimated_cost_usd, decision, created_at)`
- `traces_index (run_id, user_id, workflow, cost_usd, latency_ms, status, created_at)`
- `conversations (id, idea_id, turns_json, updated_at)`

## 3. Knowledge Base Tables (M6 & M7)
- `cards (id, name, one_liner, problem, customer, niche, stage, funding_usd, source, url, published_at, fetched_at, text)`
- `card_sources (id, card_id, platform, url, fetched_at)`
- `chunks (chunk_id, card_id, content, embedding_json, date)`
- `niches (id, name, size, trend_slope, gaps_json)`
- `niche_stats (id, niche_id, month, launches, mentions)`
- `ingestion_runs (run_id, source, added, dropped, created_at)`

## 4. Redis / TTL Cache Key Format
- Verdict cache: `verdict:{idea_id}:{version}:{profile_hash}:{rubric_version}` (TTL: 15 min)
- Retrieval cache: `retrieval:{query_hash}:{filters_hash}` (TTL: 10 min)
- Tool fetch cache: `tool:{url_hash}` (TTL: 60 min)
