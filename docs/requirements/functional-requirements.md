# Functional Requirements and Current Coverage

These user capabilities describe the intended product. The status column
reflects the current implementation in this repository; “partial” means the
flow exists but is limited by prototype data, heuristic behavior, process-local
state, or gaps in integration.

| ID | User capability | Observable acceptance behavior | Current coverage |
|---|---|---|---|
| **U1** | Sign up, log in, and save a student profile. | Register/login returns a signed token; profile is read and updated; profile fields influence feasibility and goal-specific weights. | **Implemented locally.** Passwords are scrypt-hashed and profile rows persist in SQLite. Token secret is ephemeral unless `SESSION_SECRET` is configured. |
| **U2** | Discover ideas for a niche. | A run returns generated candidates with evidence, debate log, scores/verdicts, and dropped ideas. | **Partial.** Four template-based drafts are generated using local evidence; results are saved and ranked. Seed data includes synthetic records. |
| **U3** | Watch agent work live. | An authenticated client receives ordered step and completion/error events and can retrieve current run status. | **Implemented.** PostgreSQL queue workers share persisted run state/events and use leases; SQLite development remains single-process. Expired PostgreSQL jobs fail rather than replay. |
| **U4** | Approve or decline expensive deep search. | Deep search pauses when projected cost exceeds the configured budget; decision is persisted; either response resumes the workflow. | **Partial.** The current Validate path estimates a fixed `$0.22`, uses Hacker News only, and records the decision in the selected SQL database. |
| **U5** | Submit an idea and answer clarification. | Invalid inputs are rejected; missing risk details or a near-capacity estimate can pause for an answer before scoring. | **Implemented with narrow checks.** `skipClarify` can bypass the question; the answer populates `riskNotes`. |
| **U6** | Read an explainable verdict. | The result includes one of four labels, four gates, six dimension scores, weights, confidence, stability, evidence IDs, and gate reasons. | **Implemented in the API and UI.** Score inputs are heuristic or optional external scorer outputs; they are not independently validated market facts. |
| **U7** | See/apply “What would make this GO?” | M11 returns counterfactual suggestions; applying an adjustment creates a new version and recomputes the verdict. | **Partial.** Rule-engine suggestions are generated; the API supports score or hours adjustments. |
| **U8** | Challenge a verdict dimension. | A challenge is checked against evidence; accepted challenges reduce the affected dimension and confidence and save a new version. | **Partial.** Matching relies on cited ID membership and simple token overlap, not a semantic adjudicator. |
| **U9** | Compare ideas and inspect history. | Users see only their own ideas, compare up to four selected IDs, and inspect saved versions. | **Implemented.** API and UI exist; idea/version writes use the selected SQL database. |
| **U10** | Understand insufficient evidence. | The response identifies evidence gate reasons and low-confidence outcomes rather than labeling unsupported claims as verified. | **Implemented in verdict payload.** Availability and quality of evidence depend on the seeded/local corpus and retrieval heuristics. |

## Shared acceptance expectations

1. Authenticated read operations must scope idea and run access to the current
   user.
2. The language model/scorer must not decide the final verdict label; M11 must
   compute it from validated dimensions, evidence counts, profile, and rules.
3. Missing evidence, failed hard gates, low confidence, and instability must be
   distinguishable in the returned verdict structure.
4. A changed idea should produce a new version rather than overwrite the
   previous evaluation.
5. A user-declined deep search must continue using the non-deep-search path.
6. User-facing evidence should retain card/chunk identifiers and source links.

## Out of scope for the current prototype

- Production identity, password reset, account verification, or session
  revocation.
- Durable distributed workflow execution and cross-replica run state.
- Guaranteed provenance or freshness for the synthetic seed corpus.
- Production-grade model quality, independent scorer calibration, or legal
  review.
- A fully deployed service topology with shared Postgres/Redis and complete
  network-policy verification.
