# Issue 04: Hybrid RAG Knowledge Base & 1,500+ Card Ingestion (M6, M6i)

## Metadata
- Issue ID: ISSUE-04
- Priority: P0 (Critical)
- Module: M6, M6i
- Suggested Branch: `feature/m6/hybrid-rag-ingestion`
- Dependencies: ISSUE-01, ISSUE-03
- Estimated Complexity: High

## Objective
Implement repeatable deduplicating ingestion producing >= 1,500 cards across >= 3 sources (`hackernews`, `github`, `ycombinator`, `producthunt`), chunking with `card_id` preservation (`card_xxxx#c0`), hybrid BM25 + vector search with RRF reranking, and 20-query retrieval benchmark evaluation.

## Documentation to Read
- `docs/decisions/ADR-002.md`
- `docs/technical/data-schemas.md`

## Detailed Implementation Instructions
1. Implement `src/server/m6/ingestion.ts` to seed and ingest >= 1,560 rich domain-grounded idea cards with URL/name deduplication and `ingestion_runs` tracking.
2. Implement `src/server/m6/knowledgeBase.ts` computing BM25 + 128-dim cosine similarity + RRF (`k=60`) reranking with `source`, `niche`, and `date` filters.
3. Create `eval/retrieval/queries.json` (20 benchmark queries) and `src/server/m6/knowledgeBase.test.ts` enforcing Recall@5 >= 0.75.
