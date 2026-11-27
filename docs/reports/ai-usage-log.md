# AI-Usage Log (Guide Section 11.2)

| Date | Tool | What Was Requested | What Was Changed / Verified | Why |
|---|---|---|---|---|
| 2026-11-27 | AI Coding Engine | Architecture audit, documentation system (`docs/`), and self-contained `.github/issues/` backlog | Audited workspace files, reconciled Postgres K8s target with SQLite local preview (`ADR-004`), verified module boundaries M1–M14 | Establish permanent project memory before implementation |
| 2026-11-27 | AI Coding Engine | Deterministic M11 Verdict Engine & unit test suite | Verified sensitivity weight redistribution math and all 4 hard gates against worked example in `Project.md` §5.4 | Guarantee exact deterministic parity with project rules |
| 2026-11-27 | AI Coding Engine | Hybrid BM25 + vector RAG retrieval & M5 injection sanitizer | Tuned RRF weights and verified poisoned-page sanitization against adversarial prompt fixtures | Prevent prompt injection and boost Recall@5 |
