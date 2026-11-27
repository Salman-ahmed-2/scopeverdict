# Functional Requirements (U1–U10)

| ID | User Capability | Acceptance Condition | Owning Modules |
|---|---|---|---|
| **U1** | Sign up, log in, and save a student profile | Account created with hashed password; profile (`skills`, `hours_per_week`, `weeks_available`, `team_size`, `compute`, `goal`, `interests`) persists in DB and changes verdict weights/feasibility | M1, M2 |
| **U2** | Ask for ideas in a niche or in general (Discover) | Ranked list of profile-fitted ideas returned with verdict cards, gap citations, and debate pruning summary | M1, M3, M7, M8, M9, M11 |
| **U3** | Watch agents work live | Real-time SSE progress stream showing active agent, tool calls, step latency, and cumulative spend | M1, M3, M13 |
| **U4** | Approve or decline an expensive deep search | Orchestrator pauses at budget threshold, states estimated cost, and waits for `/approve` or decline | M1, M3, M12 |
| **U5** | Submit own idea (Validate) and answer clarifying questions | Only gate/score-affecting questions asked; deterministic verdict card rendered | M1, M3, M9, M10, M11 |
| **U6** | Read a complete verdict card | Displays verdict (`GO`/`PIVOT`/`NO-GO`/`INSUFFICIENT_EVIDENCE`), 4 hard gates, 6 dimension scores with evidence links, weights, confidence, and `STABLE`/`BORDERLINE` | M1, M11 |
| **U7** | Ask "What would make this GO?" | Minimal actionable counterfactual changes computed by M11; applying one produces version 2 | M1, M3, M11 |
| **U8** | Press "Challenge" on a claim | Critic re-evaluates objection against M6 evidence; accepted objections reduce score by `0.5` (max `1.0`) and confidence by `0.1`; unsupported objections discarded | M1, M8, M12, M11 |
| **U9** | Compare ideas and view version history | Lists past ideas and versions; side-by-side comparison across all 6 dimensions | M1, M2 |
| **U10** | See why a verdict is `INSUFFICIENT_EVIDENCE` | Explicitly lists missing platforms/sources or low confidence (`< 0.50`) without guessing | M1, M11 |
