# M10 Scorer Labeling Guide

This guide prepares evidence-backed labels for the six M10 score dimensions.
It does not create labels automatically. A person must review each score and
its cited evidence; do not use generated labels or the historical benchmark
summary as ground truth.

## What counts as one example

One row is one idea scored on one dimension. To meet the current dataset
builder's minimums, provide at least 300 training rows and 60 separately
reviewed evaluation rows. Both sets must cover all six dimensions; training
rows must collectively include integer score levels 0 through 5. An
idea/dimension pair may appear only once, and an `idea_id` must not occur in
both sets.

As a minimum-count illustration, 50 training ideas scored on all six
dimensions produce 300 rows; 10 different evaluation ideas scored on all six
dimensions produce 60. Ten held-out ideas is a very small evaluation set, so
collect more independent held-out ideas if possible. The builder's minimums
make the files structurally usable; they do not prove model quality or that
the labels are representative.

## Scoring guidance

Use the dimension anchors in [`../../rubrics/rubrics.json`](../../rubrics/rubrics.json)
and record the rubric version used. Score each dimension independently from
0 to 5. Prefer integer scores for consistent annotation. Confidence is the
annotator's confidence in the score, from 0 to 1; it is not model confidence.

- `demand_pain`: evidence of repeated user pain, source independence, breadth,
  urgency, and trend.
- `competition`: direct competitors and market saturation. A higher score
  means more room for the proposed project to enter.
- `differentiation`: evidence-backed novelty or underserved workflow, not
  novelty asserted by the idea author.
- `feasibility`: required skills, time, team, compute, and build scope. Include
  the student profile in the idea object so this score has context.
- `risk`: legal, privacy, safety, platform, and operational exposure. A higher
  score means lower/manageable risk under the rubric.
- `learning`: expected learning and portfolio value for the stated goal.

Every score should have a concise reason that explains how the cited evidence
and available context support the rating. Do not cite evidence that does not
support that dimension. If evidence is insufficient, score cautiously, use
low confidence, and explain what is missing; do not fabricate citations.

## Input JSONL format

Create one JSON object per line. This is a format example only, not a labeled
example and must not be copied as training data:

```json
{"idea_id":"REPLACE_WITH_STABLE_ID","idea":{"title":"REPLACE","summary":"REPLACE","problem":"REPLACE","profile":{"skills":["REPLACE"],"hours_per_week":10,"weeks_available":8,"team_size":1,"compute":"laptop","goal":"portfolio"},"features":{}},"dimension":"demand_pain","score":0,"confidence":0.0,"reason":"REPLACE_WITH_REVIEWER_RATIONALE","evidence_ids":["REPLACE_WITH_EVIDENCE_ID"],"evidence":[{"evidence_id":"REPLACE_WITH_EVIDENCE_ID","quote":"REPLACE_WITH_SUPPORTING_EXCERPT","source":"REPLACE_WITH_SOURCE_NAME","url":"https://replace-with-real-source.example/"}],"human_reviewed":false}
```

Required fields and validation:

- `idea_id`: stable identifier for the underlying idea, shared by its six
  dimension rows.
- `idea`: a non-empty string or object. Include the project description and
  profile/context relevant to the score.
- `dimension`: exactly one of `demand_pain`, `competition`,
  `differentiation`, `feasibility`, `risk`, or `learning`.
- `score`: number from 0 to 5. Ensure the training set includes score levels
  0, 1, 2, 3, 4, and 5.
- `confidence`: number from 0 to 1.
- `reason`: non-empty reviewer-written rationale.
- `evidence_ids`: non-empty, unique IDs that also occur in `evidence`.
- `evidence`: non-empty list. Each item must have an `evidence_id`, a
  non-empty `source`, and an absolute HTTP(S) `url`. Add a short `quote` that
  supports the score.
- `human_reviewed`: `false` for training rows and `true` only for
  independently reviewed evaluation rows.
- Reviewed evaluation rows also require a pseudonymous `reviewer_id` and an
  ISO 8601 `reviewed_at` timestamp, for example `"2026-12-10T12:00:00Z"`.

All score labels must be assigned by people using the rubric; do not generate
training targets with an LLM or infer them from unrelated outcomes. In this
file format, `human_reviewed: true` specifically marks the independently
reviewed holdout rows and requires reviewer metadata. A training row's
`human_reviewed: false` flag means it is not part of that held-out evaluation
set; it does not permit synthetic or unreviewed training labels.

The current builder checks structure and split leakage; it cannot verify that
a source is genuine, that a person performed the review, or that a citation
actually supports a score. Keep private or personal data out of examples, and
check each source's license and reuse terms before including its text.

## Build the model-ready splits

Keep the raw labeled input private and out of Git. After the counts and review
are complete, run:

```bash
python jobs/finetune/build_dataset.py \
  --input /path/to/reviewed-labels.jsonl \
  --out-dir jobs/finetune/data
```

The builder reports the resulting counts or stops with a specific validation
error. The current checked-in [`eval/labelled_ideas.json`](../../eval/labelled_ideas.json)
contains only 12 verdict-evaluation ideas and dimension scores without the
evidence records required here. It is not a replacement for this dataset.
Likewise, `eval/finetune/benchmark_results.json` contains explicitly
unverified summary claims, not source labels or trained weights.

Once a valid dataset exists, upload the local JSONL file to the Colab training
notebook, use a GPU runtime, and evaluate only on the held-out reviewed split.
Keep private labels private. Validate the QLoRA workflow against the actual
Colab GPU and installed Transformers/TRL versions before interpreting results.
