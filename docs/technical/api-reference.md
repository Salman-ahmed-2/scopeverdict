# API Reference (M1 Public Gateway & Internal Contracts)

## 1. Health & Observability
- `GET /api/health` — Process liveness (`{ status: "ok", service: "gateway" }`)
- `GET /api/ready` — Database and knowledge base readiness (`{ ready: true, cards: 1560 }`)
- `GET /api/metrics` — Aggregated AgenticOps telemetry (cost per verdict, cache hit rate, latency per agent, fallback rate, approvals, blocked injections)

## 2. Authentication & Profile (M1 -> M2)
- `POST /api/auth/register` — `{ email, password, name? }` -> `{ token, user, profile }`
- `POST /api/auth/login` — `{ email, password }` -> `{ token, user, profile }`
- `POST /api/auth/demo` — Signs into seeded demo student account (`student@nuces.edu.pk`) for quick testing
- `GET /api/profile` — Returns current authenticated student profile
- `PUT /api/profile` — Updates `skills`, `hours_per_week`, `weeks_available`, `team_size`, `compute`, `goal`, `interests`

## 3. Workflows & Runs (M1 -> M3 -> M12)
- `POST /api/discover` — `{ nicheWish, maxIdeas? }` -> `{ runId }`
- `POST /api/validate` — `{ title, summary, problem, customer, nicheTags, estimatedHours?, deepSearch?, riskNotes? }` -> `{ runId }`
- `GET /api/runs/:id` — Current run state, trace steps, pending questions/approvals, and result payload
- `GET /api/runs/:id/events` — Server-Sent Events (`text/event-stream`) emitting `step`, `question_required`, `approval_required`, `complete`, `error`
- `POST /api/runs/:id/answer` — `{ answer }` to resume clarifying question
- `POST /api/runs/:id/approve` — `{ decision: "approve" | "decline" }` to resolve budget gate

## 4. Ideas, Versions, Challenge, What-If & Compare (M1 -> M2 -> M11 -> M12)
- `GET /api/ideas` — List user's ideas with latest version & verdict
- `GET /api/ideas/:id/versions` — Full version timeline for an idea
- `POST /api/ideas/:id/challenge` — `{ dimension, claim, objection? }` -> Critic checks evidence; creates updated verdict/version if accepted
- `POST /api/ideas/:id/whatif` — `{ changes }` -> Recomputes new version (`v+1`) via deterministic M11 engine
- `GET /api/compare?ids=idea_1,idea_2` — Side-by-side 6-dimension & gate comparison

## 5. Knowledge Base, Scouts & AgenticOps (M4–M7, M13)
- `POST /api/kb/search` — `{ query, source?, niche?, limit? }` -> Hybrid ranked evidence items
- `GET /api/kb/niches` — Niche map with monthly time series, trend classification, and gap citations
- `POST /api/scouts/run` — `{ source: "hackernews" | "github" | "ycombinator", query }` -> Runs M4 scout strictly via M5 Tool Layer
- `GET /api/ops/overview` — Traces index, prompt/rubric registry, drift report, evaluation confusion matrix & fine-tuning benchmark table
- `POST /api/ops/replay/:runId` — Replays recorded run deterministically from stored trace tool outputs
- `POST /api/ops/evaluate` — Executes M13 evaluation harness over labelled validation set
