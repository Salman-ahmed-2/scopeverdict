# Scoring, Verdict Rules, and Evaluation

## Separate score generation from decision

The application separates two concerns:

1. **M9/M10 produce six dimension scores** on a 0–5 scale, confidence values,
   short reasons, features, and evidence IDs.
2. **M11 computes the verdict** in deterministic TypeScript. It does not ask a
   language model to emit `GO`, `PIVOT`, `NO-GO`, or
   `INSUFFICIENT_EVIDENCE`.

The dimensions are `demand_pain`, `competition`, `differentiation`,
`feasibility`, `risk`, and `learning`. Rubric anchors and version labels are in
`rubrics/rubrics.json`. The loader uses the process working directory to resolve
that file.

## Current scoring path

`src/server/m9/validationAgents.ts` derives features from the user profile,
selected evidence, niche metadata, and idea text. It constructs six concurrent
scoring tasks. In the default path, M10 validates the locally suggested score
and returns it with the configured rubric version. There are optional paths:

- If `SCORER_URL` is configured and the run is not forcing hosted scoring, M10
  sends a POST to `<SCORER_URL>/score`, validates the JSON response, and uses it
  when it passes the schema check.
- When a score cannot be used or the request forces hosted scoring, M10 may
  call Gemini if `GEMINI_API_KEY` is configured. This sends idea text, features,
  rubric anchors, and up to six evidence snippets to the provider.
- If those options are unavailable or invalid, M10 returns the locally
  suggested score after clamping it to the valid range.
- For demand, competition, and differentiation, zero evidence causes an
  explicit abstention score with low confidence.

The app does not load model weights in-process. `jobs/finetune/serve_scorer.py`
loads the QLoRA adapter from `SCORER_ADAPTER_PATH` and its configured base model
from Hugging Face when run as a separate HTTP service. Follow
[`model/README.md`](../../model/README.md) to start it locally. `jobs/finetune/build_dataset.py` requires a supplied
JSONL file of evidence-backed labels, separates reviewer-attested examples
from training data by idea ID, and validates the minimum counts and score
coverage. It does not create labels or verify that reviewer attestations are
genuine. The checked-in evaluation JSON is explicitly unverified reported
data, not proof that this script trained the model that produced it. Treat
optional model labels and cost/token telemetry as prototype instrumentation.

The builder expects one JSON object per line with `idea_id`, `idea`,
`dimension`, `score`, `confidence`, `reason`, `evidence_ids`, and `evidence`.
Each evidence item must provide an `evidence_id`, source label, and absolute
HTTP(S) URL. Set `human_reviewed` to `false` for training rows. Evaluation rows
must set it to `true` and include a pseudonymous `reviewer_id` and ISO 8601
`reviewed_at` timestamp. Keep all rows for an idea in only one set. The builder
requires at least 300 training rows, at least 60 reviewer-attested evaluation
rows, all six dimensions in both sets, and integer score coverage from 0 to 5
in the training set.

```bash
python3 jobs/finetune/build_dataset.py --input /path/to/reviewed-labels.jsonl
```

For the row schema, annotation requirements, dimension-specific guidance, and
split rules, see the [M10 scorer labeling guide](../../jobs/finetune/LABELING_GUIDE.md).

## Active verdict configuration

`config/verdict-rules.json` is the configuration loaded by M11:

| Setting | Value | Effect |
|---|---:|---|
| `T_go` | 70 | Minimum weighted score for a possible GO. |
| `T_no` | 50 | Scores at/above this that do not qualify for GO become PIVOT. |
| `floor` | 1.5 | A score below this on any of the first five dimensions prevents GO and yields PIVOT unless another higher-precedence rule applies. |
| `min_confidence` | 0.50 | Lower overall confidence yields INSUFFICIENT_EVIDENCE, after non-evidence hard-gate failures. |
| `min_sources` | 3 | Minimum distinct evidence cards. |
| `min_platforms` | 2 | Minimum distinct source labels. |
| `feasibility_margin` | 1.10 | Estimated hours may not exceed 110% of available profile hours. |
| `duplicate_min_diff` | 3.0 | Minimum differentiation if an exact clone product was identified. |

Goal-specific weights sum to 100:

| Dimension | Startup | Portfolio | Course project |
|---|---:|---:|---:|
| Demand & pain | 25 | 15 | 10 |
| Competition | 20 | 15 | 10 |
| Differentiation | 20 | 15 | 15 |
| Feasibility | 15 | 25 | 35 |
| Risk | 15 | 10 | 10 |
| Learning | 5 | 20 | 20 |

The weighted score is `round1(sum(weight × score) / 5)`, yielding a 0–100
number. The confidence formula is
`round2(0.7 × mean(dimension confidence) + 0.3 × min(1, distinct sources / 5))`.

## Decision precedence

M11 evaluates rules in this order:

1. If the evidence gate fails, return `INSUFFICIENT_EVIDENCE`.
2. If feasibility, risk, or duplicate gate fails, return `NO-GO`.
3. If overall confidence is below the configured minimum, return
   `INSUFFICIENT_EVIDENCE`.
4. If weighted score is at least `T_go` and none of the first five dimensions
   is below `floor`, return `GO`.
5. Otherwise, if weighted score is at least `T_no` **or** a floor is breached,
   return `PIVOT`.
6. Return `NO-GO` for the remaining low-score case.

The floor check covers demand, competition, differentiation, feasibility, and
risk; it does not include learning. `gate_reasons` describes each gate even
when another higher-precedence gate determines the verdict.

## Stability and counterfactual suggestions

Stability is computed with 14 deterministic perturbations:

- For each of six dimension weights, multiply by 0.8 and 1.2, then redistribute
  the weight difference proportionally across the other dimensions (12 runs).
- Move the least-confident dimension score by -1 and +1, clamped to 0–5 (2
  runs).

Any perturbation that changes the verdict marks the result `BORDERLINE`;
otherwise it is `STABLE`. These are sensitivity scenarios, not statistical
confidence intervals.

When feasibility fails, M11 can suggest a scope reduction. If evidence and risk
pass but the verdict is not a stable GO, it tries single-dimension increments
of 0.5, 1.0, 1.5, and 2.0 for the first five dimensions and ranks up to three
candidate improvements. Suggestions are calculations over current model
scores, not promises that real-world project changes will achieve those scores.

## Evaluation assets and limitations

- `eval/labelled_ideas.json` is the labelled verdict evaluation input.
- `src/server/m13/agenticOps.ts` computes baseline and tuned confusion
  matrices from that file. Its baseline thresholds are defined in code; tuned
  results use the active verdict configuration.
- `eval/retrieval/queries.json` contains 20 retrieval test queries.
  `src/server/m6/knowledgeBase.test.ts` computes matches and asserts Recall@5
  of at least 0.75.
- `eval/finetune/benchmark_results.json` contains an unverified, checked-in
  model-comparison summary. M13 reads and returns it as static JSON rather than
  reproducing the model runs.
- The `retrievalBenchmark` summary in the AgenticOps harness currently includes
  fixed reported values; use the actual test run for a fresh retrieval result.

Unit tests in `src/server/m11/verdictEngine.test.ts` cover the worked example,
hard gates, confidence, score floor, What-If suggestions, and challenge
penalties. These prove rule behavior for test inputs, not predictive validity
or calibration on real users and market outcomes.
