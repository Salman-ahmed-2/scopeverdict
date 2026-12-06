# Discover Workflow

## What Discover returns

Discover generates a small set of profile-aware draft ideas for a requested
niche, evaluates surviving drafts with the same evidence/scoring/verdict path
used by Validate, saves them as `generated` ideas, and ranks survivors by
verdict score. It also returns dropped drafts and their debate logs.

The current idea generator is deterministic TypeScript. It creates four
template-based proposals, not free-form LLM output. Its evidence comes from the
local knowledge base, which includes synthetic seed fixtures; citations should
not be confused with independently verified market research.

## Request and asynchronous lifecycle

1. The client sends `POST /api/discover` with an optional `nicheWish` string.
   The route defaults an empty/missing value to `devtools`, checks the session,
   starts a run, and returns HTTP `202` with `{ runId, status }`.
2. `startDiscoverRun()` creates a `run_<short-id>` snapshot and sets the run
   budget from `BUDGET_DEFAULT_USD` (default `$0.15`). With PostgreSQL it
   transactionally enqueues the run for a worker; SQLite development starts
   `executeDiscover()` in-process.
3. Each recorded step is appended to the run, updates reported spend, writes one
   JSON object to the run's trace file, and emits an SSE `step` event.
4. The client can retrieve state with `GET /api/runs/:id`, or subscribe to
   `GET /api/runs/:id/events`. A new SSE subscriber receives the run's buffered
   events followed by future events.
5. On success, the run stores `discoverResult`, marks itself `completed`,
   upserts a trace summary, and persists the final state and event. On an
   exception, it records a failure status and error and persists the error
   event.

The API checks that the authenticated user owns the run before returning its
state or events. Completed state and event history survive restarts. PostgreSQL
workers coordinate through leased queue rows; expired jobs are marked failed
rather than replayed. SQLite's in-process runs interrupted while executing are
marked failed on their first read.

## Execution details

```text
POST /api/discover
  └─ persist run; enqueue on PostgreSQL (or execute in-process with SQLite)
      ├─ read user profile
      ├─ sanitize niche wish
      ├─ M8: select target niche and retrieve initial evidence pool
      ├─ M8: draft four candidates and record Ideator/Gap Analyst/Skeptic/Critic logs
      └─ for each surviving draft
          ├─ M6: search for draft title + problem (up to 6 cards)
          ├─ M9/M10: calculate features and score six dimensions concurrently
          ├─ M11: apply rules and produce verdict
          └─ M2: save generated idea, version 1, verdict, and dimension rows
      ├─ sort survivors by descending verdict score
      ├─ M13: index run summary
      └─ emit complete event
```

### Drafting and debate

`runIdeationDebate()` in `src/server/m8/ideaGenerator.ts`:

- Chooses a matching niche using the stored niche summaries and the user's
  profile interests as fallback.
- Searches for up to ten evidence items using the niche wish and the first
  profile skills; if fewer than three are found, it searches the target niche.
- Constructs four fixed proposal templates. Hours are derived from total
  profile capacity (with minimum estimates for the first three templates).
- Writes two rounds of log entries: proposal/gap attachment, then a skeptic
  objection and critic evidence check.
- Drops the oversized enterprise-style draft only if it exceeds 110% of
  available hours and the challenge is supported by cited evidence.

The current code does not perform three rounds, does not require every idea to
have two independent citations, and does not drop ideas for two fatal
objections. The log describes deterministic checks, not independent LLM
agents.

### Evidence and scoring

For each survivor the orchestrator performs another M6 query using title and
problem text (limit six) and passes the returned evidence to M9. M9 calculates
evidence counts, niche/trend features, feasibility, risk, clone, demand,
competition, differentiation, and learning features. It then invokes six
dimension scoring requests concurrently. M10 uses the `SCORER_URL` endpoint if
configured and not forced to hosted scoring; otherwise it validates the local
suggested score, with optional Gemini fallback for the cases that need it.

M11 consumes those scores and evidence-source counts. Its verdict rules are
shared with Validate and are described in [Verdict Calibration](../ml/verdict-calibration.md).

## Result shape

`GET /api/runs/:id` includes the shared run fields (`runId`, `workflow`,
`status`, `spentUsd`, `budgetLimitUsd`, `steps`) and, when complete:

```json
{
  "discoverResult": {
    "nicheWish": "devtools",
    "survivors": [
      {
        "ideaId": "idea_ab12cd34",
        "title": "DEVTOOLS Regression & Policy Guard",
        "summary": "A lightweight tool that catches configuration regressions.",
        "verdict": {
          "verdict": "PIVOT",
          "score": 64.2
        },
        "debateLog": []
      }
    ],
    "droppedIdeas": [
      {
        "title": "Enterprise Multi-Region DEVTOOLS Mesh & Billing Suite",
        "dropReason": "Defeated in Round 2 debate: ..."
      }
    ]
  }
}
```

The sample is abbreviated: the actual verdict includes gates, scores, weights,
thresholds, stability, confidence, sensitivity, and What-If suggestions.

## Observability and failure notes

- Each run trace step includes an agent/tool label, inputs/outputs, reported
  tokens, cost, latency, model label, retries, cache hit, and error field.
- Trace and cost values for deterministic local paths are illustrative
  instrumentation values in code, not measured provider billing.
- A database, retrieval, scorer, or verdict exception marks the run `failed`;
  the error message is exposed through run state and an SSE `error` event.
- A failure before the trace-index upsert can leave SQL trace steps without a
  completed summary row.
- `discoverResult` is only assigned at the end of the successful workflow; a
  failed run may have partial steps but no partial survivor result.
