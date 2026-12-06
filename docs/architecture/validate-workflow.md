# Validate Workflow

## Overview

Validate takes a user's project description and profile, optionally pauses for
clarification or deep-search approval, retrieves local evidence, obtains six
dimension scores, computes a deterministic verdict, saves a new idea/version,
and streams progress. The orchestration and run state are held in the web
server process in SQLite development. With PostgreSQL, run state and queued
work are durable and shared by gateway/orchestrator workers.

The primary implementation is `startValidateRun()` and
`continueValidateRun()` in `src/server/m3/orchestrator.ts`; HTTP routes live in
`server.ts`.

## Start a run

`POST /api/validate` requires authentication. The server validates the body
with `validateIdeaInput()`:

- `title`: 3–120 characters.
- `summary` and `problem`: at least 10 characters each.
- `estimatedHours`: defaults to 120 and must be 5–2000.
- `customer`: defaults to “Software engineers and students”.
- `nicheTags`: defaults to `["devtools"]` if absent or empty.
- `riskNotes`: defaults to an empty string.
- `deepSearch`: converted to a Boolean.
- `skipClarify`: optional route-level Boolean, used to skip the initial
  clarification check.

The route returns HTTP `202` with `{ runId, status }`. Title, summary, and
problem are screened before the run continues. The run snapshot is stored in
the selected SQL database before processing starts. PostgreSQL enqueues a
worker job in the same transaction; SQLite executes asynchronously in-process.

## Lifecycle and gates

```text
POST /api/validate
   │
   ├─ validate and screen input
   ├─ create run; record input-rail trace step
   ├─ clarification gate
   │    ├─ missing riskNotes OR estimate within 15h of profile capacity
   │    └─ status=awaiting_question → POST /api/runs/:id/answer
   ├─ deep-search budget gate (only when deepSearch=true)
   │    ├─ projected addition is $0.22; default budget is $0.15
   │    └─ status=awaiting_approval → POST /api/runs/:id/approve
   ├─ optionally scout Hacker News and ingest returned/fallback cards
   ├─ retrieve up to 8 evidence items; apply relevance score filter
   ├─ run six dimension scoring tasks concurrently
   ├─ compute and persist M11 verdict and idea version
   └─ status=completed and emit complete
```

### Clarifying question

Unless the client passes `skipClarify: true`, the workflow pauses when
`riskNotes` is empty **or** `estimatedHours` is within 15 hours of the user's
total available hours (`hours_per_week × weeks_available × team_size`). It asks
whether the MVP uses private data, restricted APIs, or paid compute. The
question's `field` is `riskNotes`; its answer is sanitized and written into
that field before processing resumes.

The current check does not ask an independent set of questions about skills,
team composition, or every potentially missing requirement. A client can
skip the clarification using the existing request flag.

### Optional deep search and budget consent

When deep search is enabled, M3 projects an additional `$0.22`. If that amount
added to reported spend exceeds `BUDGET_DEFAULT_USD`, the run enters
`awaiting_approval` and reports estimated total and limit. The default limit is
`$0.15`, so a new deep-search run normally pauses.

- `approve`: records the decision, runs the Hacker News scout, ingests its
  cards, then continues with retrieval and scoring.
- `decline`: records the decision, turns off deep search, and continues the
  local workflow.

Only the Hacker News scout is invoked by this Validate path. `POST
/api/scouts/run` is a separate endpoint that also allows the GitHub source.

## Evidence retrieval and scoring

The workflow searches for the title, summary, and problem text with the first
niche tag and a limit of eight. It uses items whose retrieval score is at least
`0.032`; if none meet that threshold, it retains the top result (if any).
This aims to avoid forcing irrelevant evidence while still letting the scorer
report a low-evidence result.

`runParallelValidationAgents()` computes context features and launches scoring
requests for `demand_pain`, `competition`, `differentiation`, `feasibility`,
`risk`, and `learning` with `Promise.all`. Evidence counts are based on
distinct card IDs and distinct source labels in the selected results. M10 may
use a configured scorer endpoint or hosted Gemini path; by default it returns
validated locally suggested scores. See [Verdict Calibration](../ml/verdict-calibration.md).

## Verdict and persistence

M11 reads the configured thresholds, weights, and gates, then returns a
`VerdictResult`. The idea is saved with source `own`, version 1 (or the next
version where applicable), its evidence payload, verdict payload, and
dimension rows. The route/API does not return a separate “declined” status:
declining only the optional expensive work continues normal validation.

Rules in `config/verdict-rules.json` currently define:

- At least 3 distinct evidence cards on at least 2 source platforms.
- Feasibility up to 110% of profile hour capacity.
- No detected risk blocker.
- If an exact clone is identified, differentiation must be at least 3.0.
- Minimum confidence 0.50; goal-specific dimension weights; thresholds
  `T_go=70`, `T_no=50`, and floor `1.5`.

The exact precedence and sensitivity analysis are documented in
[Verdict Calibration](../ml/verdict-calibration.md).

## Run status, response, and events

Possible run statuses are `queued`, `running`, `awaiting_question`, `awaiting_approval`,
`completed`, and `failed` (the type also reserves `declined`, but this path
does not currently set it). `GET /api/runs/:id` returns run metadata, steps,
pending question/approval, result fields, and error. The endpoint and SSE
endpoint verify run ownership.

SSE event names are:

- `step`: trace step summary and cumulative reported spend.
- `question_required`: clarification payload.
- `approval_required`: approval payload and cost rationale.
- `complete`: `validateResult` with idea ID, version, verdict, and evidence.
- `error`: failure message.

The event stream first replays buffered events from the SQL snapshot. With
PostgreSQL, live SSE connections poll persisted events, and answers/approvals
enqueue continuation jobs transactionally. A worker whose lease expires causes
the run to fail without automatic replay, avoiding duplicate side effects.
SQLite's paused runs can be restored, but an interrupted in-process run is
marked failed on its next read.

## Related version actions

After a verdict exists, the API provides separate actions:

- `POST /api/ideas/:id/challenge` checks cited evidence and can apply a
  dimension score/confidence penalty when supported.
- `POST /api/ideas/:id/whatif` adjusts a score or changes estimated hours and
  writes a new version.

These are API operations outside the initial Validate run state machine; see
the [API Reference](../technical/api-reference.md) for request shapes.
