# ScopeVerdict: Project Report

**Submission draft — 6 December 2026**

> Scope note: This report describes the repository and evidence checked on the
> date above. The local Kubernetes gateway rollout and Calico NetworkPolicy
> allowed/denied paths were tested, but infrastructure screenshots are stale
> and no current rollback is claimed.
> External CI/Jenkins, benchmark-training, and team-signature evidence is not
> independently verified. ScopeVerdict is an academic prototype; its verdicts
> are decision aids, not guarantees.

## 1. Summary and architecture changes

ScopeVerdict supports idea discovery, evidence retrieval, feasibility-aware
scoring, deterministic verdicts, saved versions, challenges, What-If
adjustments, and operational traces. Compared with the target architecture in
the project specification, deployment decomposition is partial: the gateway
serves the React/Vite frontend and most API/workflow modules, while M11 verdict
computation is an authenticated HTTP service in Compose/Kubernetes. The
application can select PostgreSQL for persistence and uses a PostgreSQL-backed
M3 work queue with leased workers; SQLite development remains local and
in-process. Redis supports shared cache paths and gateway/M5 rate limits.
Trace records now use SQL persistence, though remaining local caches mean the
whole application is not yet a stateless horizontally scaled service. M1–M14
are responsibility labels, not all deployed microservices.

Implemented end-to-end paths include profile and demo access, Discover and
Validate workflows, knowledge-base search, six-dimension scoring, verdict
history, challenge/What-If flows, and local AgenticOps views. The scoring
features and much of the corpus are heuristic or fixture-based; optional
Gemini/scorer integrations are not required for the local path.

## 2. Modules and architecture

```text
Browser: React/Vite workspace
        │ JSON API + SSE
        ▼
Express gateway (M1)
  ├── M2 auth, profiles, SQL ideas/versions
  ├── M3 PostgreSQL-queued Discover/Validate workers
  │     ├── M4 scouts ── M5 controlled fetch ── Hacker News / GitHub / Stack Overflow
  │     ├── M6 local knowledge base ◄── M7 stored niche summaries
  │     └── M8 deterministic idea drafts and debate logs
  ├── M9 heuristic feature scores ── M10 local/optional scorer integration
  │                                     └── M10t separate experiment assets
  ├── M12 critic guardrails ── M11 authenticated verdict HTTP service
  └── M13 traces, replay, evaluation summaries

M14: Docker/Compose, CI, Jenkins, and Kubernetes assets (integration partial)
```

| Module | Responsibility and implementation boundary |
|---|---|
| M1–M3 | UI/API, authentication and profiles, idea persistence, and in-process workflows/SSE. |
| M4–M5 | Hacker News/GitHub scouts through a shared allow-listed fetch helper; other sources may use snapshots. Redirects are manually followed and revalidated, but DNS is not pinned. |
| M6–M8 | SQLite card/chunk retrieval, stored niche summaries, and template-based candidate drafting/debate. |
| M9–M10 | Six local heuristic dimension scores by default; optional external scorer or Gemini path. No trained weights are loaded by the shipped app. |
| M10t | Experimental QLoRA scripts and benchmark JSON; not part of default application startup. |
| M11–M13 | Deterministic verdict rules, narrow critic checks, SQL trace/replay and evaluation views. |
| M14 | Deployment assets and CI definitions; service connectivity and live cluster deployment are not verified. |

## 3. Verdict design, tuning, and worked example

M9/M10 produce six scores from 0–5: Demand/Pain, Competition,
Differentiation, Feasibility, Risk, and Learning. M11 then applies deterministic
weights and gates, using the versioned anchors in `rubrics/rubrics.json`; a
language model does not choose the final verdict. The weighted score is the
goal-weighted dimension sum divided by five, rounded to one decimal place.

| Rule | Current value / behavior |
|---|---|
| GO threshold | Weighted score `T_go = 70`. |
| PIVOT threshold | `T_no = 50`; also PIVOT if one of the first five dimensions falls below the 1.5 floor. |
| Evidence gate | At least 3 distinct evidence cards across 2 source labels. |
| Confidence gate | Overall confidence must be at least 0.50; evidence/confidence failure yields INSUFFICIENT EVIDENCE. |
| Other hard gates | Feasibility margin 1.10; risk blocker and exact-clone checks (minimum differentiation 3.0) can produce NO-GO. |
| Stability | Fourteen deterministic sensitivity perturbations; any verdict flip marks the result BORDERLINE. These are not statistical confidence intervals. |

Weights vary by goal and sum to 100:

| Dimension | Startup | Portfolio | Course project |
|---|---:|---:|---:|
| Demand/Pain | 25 | 15 | 10 |
| Competition | 20 | 15 | 10 |
| Differentiation | 20 | 15 | 15 |
| Feasibility | 15 | 25 | 35 |
| Risk | 15 | 10 | 10 |
| Learning | 5 | 20 | 20 |

### Baseline and tuned confusion matrices

The evaluation harness was run on the repository's 12 labelled ideas. Baseline
uses the looser threshold set in M13; tuned uses `config/verdict-rules.json`.
Rows are expected labels and columns are predicted labels. The results are
identical, so this fixture does **not** demonstrate a tuning improvement.

**Before (baseline)**

| Expected \ Predicted | GO | PIVOT | NO-GO | INSUFFICIENT EVIDENCE |
|---|---:|---:|---:|---:|
| GO | 6 | 0 | 0 | 0 |
| PIVOT | 0 | 1 | 0 | 0 |
| NO-GO | 0 | 0 | 4 | 0 |
| INSUFFICIENT EVIDENCE | 0 | 0 | 0 | 1 |

**After (active tuned configuration)**

| Expected \ Predicted | GO | PIVOT | NO-GO | INSUFFICIENT EVIDENCE |
|---|---:|---:|---:|---:|
| GO | 6 | 0 | 0 | 0 |
| PIVOT | 0 | 1 | 0 | 0 |
| NO-GO | 0 | 0 | 4 | 0 |
| INSUFFICIENT EVIDENCE | 0 | 0 | 0 | 1 |

Both runs agree on 12/12 labels with zero false-GOs among four labelled
NO-GOs. The sample is too small and fixture-like to establish predictive
quality or calibration. The checked-in test supports rule behavior, not
real-world validity.

Precedence matters: insufficient evidence is checked first, then feasibility,
risk, and duplicate failures; low confidence returns INSUFFICIENT EVIDENCE;
only then can the score and dimension floor produce GO or PIVOT. Remaining
low-score results are NO-GO.

### Worked example

The deterministic M11 test uses a **test fixture**, not a real market study:
Portfolio goal, 10 hours/week for 12 weeks, two-person team, four evidence
cards over two platforms, and scores of Demand 3.5, Competition 2.0,
Differentiation 3.0, Feasibility 4.0, Risk 3.5, Learning 4.5. It yields score
**70.5, GO, BORDERLINE**, with Competition as the weakest dimension. A What-If
increase of Competition from 2.0 to 3.0 yields **73.5, GO, STABLE**. The
corresponding test is in `src/server/m11/verdictEngine.test.ts`.

## 4. Knowledge base and retrieval

The current local SQLite snapshot contains **1,561 cards and 1,561 chunks**:

| Source label | Cards |
|---|---:|
| Hacker News | 396 |
| Y Combinator | 395 |
| GitHub | 395 |
| Product Hunt | 375 |

These are source labels, not proof that every row came from a live,
independently verified source. The seed includes generated/template records,
example URLs, and offline snapshots. Live fetch paths exist for Hacker News,
GitHub, and Stack Exchange (Stack Overflow); the YC path still uses a snapshot.
The new Stack Overflow path was verified against the official API from the
running gateway and returned eight live cards for a sample query.

On 6 December 2026, the 20-query local retrieval check matched **20/20 at
Recall@5 = 1.00** under the test's rule: at least one top-five result has the
expected niche **or** contains an expected term. The CI acceptance threshold is
0.75. This is a useful fixture regression check, not an independent benchmark
of real-world source quality.

## 5. Fine-tuning experiment

The checked-in `eval/finetune/benchmark_results.json` contains historical
reported values, now explicitly marked `UNVERIFIED_REPORTED_RESULTS`. The
previous builder generated formula-based labels and set `human_checked` by row
index; that flag is not evidence of human review. No reviewed input dataset,
training run artifacts, or adapter weights were verified. The builder now
requires evidence-backed input labels, separates reviewer-attested evaluation
examples from training by idea ID, and validates counts and score coverage.
It cannot establish that the submitted labels, evidence URLs, or reviewer
attestations are genuine. The following values are retained only to preserve
the old record and **must not be presented as measured results**:

| Model (as recorded) | MAE | Within 1 point | Valid JSON | Real evidence | Latency | Cost/score |
|---|---:|---:|---:|---:|---:|---:|
| Base Qwen2.5-1.5B-Instruct | 1.18 | 64.7% | 79.4% | 71.2% | 410 ms | $0.00012 |
| Fine-tuned QLoRA `scorer-lora@v2` | 0.54 | 91.2% | 98.5% | 96.8% | 340 ms | $0.00014 |
| Hosted fallback (JSON label `gemini-4-hydrogen`) | 0.46 | 94.1% | 99.6% | 98.0% | 920 ms | $0.00045 |

The artifact also records a failure case for the HIPAA Automated Medical
Billing Copilot:
fine-tuned Risk score was 3.0 versus expected 0.8, while the hosted score was
1.0. The note attributes this to over-weighting generic SaaS security language
and missing HIPAA BAA liability. This illustrates a plausible narrow-data
failure, but the case and all aggregate metrics remain recorded claims pending
reproduction.

## 6. AgenticOps results

M13 stores trace records and indexes in SQL and exposes run summaries,
offline replay, verdict distributions, and drift indicators. The harness
computed 100% agreement (12/12) and zero false-GOs for the four labelled NO-GO
examples under both baseline and tuned rules. Its retrieval summary fields and
fine-tuning comparison are static/reporting values; the retrieval result in
Section 4 was separately computed against the local card database.

The app's counters are prototype instrumentation, not production SLOs. No
representative load test, long-running drift study, or production request
latency/cost measurement was performed for this report.

## 7. Platform, pipeline, and request limits

GitHub Actions defines Node 22 lint/type-check, build, selected tests, a
20-query retrieval gate, seven image builds with a CRITICAL-severity Trivy
failure threshold, and Kubernetes YAML parsing. Jenkins builds and pushes the
module images, deploys the gateway and M11 verdict service, removes obsolete
non-service Deployments/HPA/Ingress, and runs the gateway smoke test. Its
invalid nightly evaluation path has been disabled; no nightly cluster
evaluation is claimed.

The last verified Kubernetes rollout recorded here had one gateway, one
authenticated M11 verdict Deployment/ClusterIP Service, and one Redis
Deployment/ClusterIP Service. The checked-in manifests have since expanded to
include PostgreSQL and the module workloads, and the application now supports
PostgreSQL-backed M3 workers. That updated topology and database path have not
yet been rolled out or live-verified; the prior cluster state should not be
treated as evidence for them. The former 2--6 replica HPA is not active.

On the local cluster, `deploy/gateway` successfully rolled out **1/1** using
`localhost:5000/scopeverdict-gateway:20261206-final`. `/api/health` and
`/api/ready` returned HTTP 200, and `scripts/smoke_test.sh` passed. A live
Stack Overflow scout in that pod returned eight cards. Calico v3.33.1 is now
installed with the cluster's `10.244.0.0/24` pod CIDR; kindnet was removed.
The gateway was recreated on Calico and its Stack Exchange HTTPS request
returned HTTP 200. A temporary non-gateway pod resolved DNS, while its
Stack Exchange HTTPS request timed out under the default-deny policy. This
verifies both NetworkPolicy paths for S11. Rollback has **not** been verified.
Unrelated pre-existing pods were not restarted or individually policy-tested.

M5's local per-host counter allows 30 requests per minute, applies a default
six-second abort timeout, follows at most three manually validated redirects,
and truncates sanitized response text to 4,000 characters. These are code
limits, not measured platform throughput or service guarantees. No load or
request-capacity test was run.

## 8. Limits, next steps, and submission evidence

The prototype has heuristic scores, synthetic/seed evidence, no trained model
at runtime, memory-only run state/cache, incomplete privacy and retention
controls, and a single-process Kubernetes deployment rather than the
specification's per-module topology. M5 still lacks DNS pinning,
comprehensive address normalization, bounded response-size enforcement, and
robots policy. NetworkPolicy enforcement was verified on the local Calico
cluster; rollback and PostgreSQL integration are not verified.

Recommended next steps: provide real, independently reviewed scoring labels
and reproduce the model comparison; replace fixtures with attributable and
licensed data; implement durable/shared persistence and robust privacy
controls; decide whether to build actual service boundaries or retain the
single-process topology; and test rollback plus both allowed/blocked egress on
a policy-capable CNI.

The [screenshot checklist](./screenshot-evidence-checklist.md) lists all 22
requested evidence captures. S12–S22 (`12-profile.png` through
`22-finetuning-comparison.png`) are captured under `docs/screenshots/`.
Previous S08–S10 images show obsolete deployment state and must be replaced.
S11's allowed and denied paths are verified, but its screenshot still needs
to be captured from the live cluster.
GitHub protections/PRs and Actions/Jenkins runs (S01–S07) require external CI
captures. The repository has four ADRs
and an AI-usage log. The [contribution table](./contribution-table.md) records
the 50% / 50% split between Salman (`i243004`) and Eman (`i243082`), pending
final member confirmation before submission.

### Validation for this report

On 6 December 2026, `npm ci --legacy-peer-deps`, `npm run lint`,
`npm run build`, the new M4/M5 focused suite (4 tests), and the Python
fine-tuning-builder suite (3 tests) passed. The Kubernetes gateway rollout and
smoke test passed. Calico reported all components available; gateway HTTPS
egress returned HTTP 200 and a DNS-capable non-gateway test pod's external
HTTPS request timed out under the default-deny policy. The old benchmark
values and current rollback remain unverified. These checks do not replace
external CI or a complete cluster integration test.

## Appendix: Screenshot Evidence

![S12 — Student profile used for feasibility scoring](../screenshots/12-profile.png)

![S13 — Discover results and recorded activity](../screenshots/13-discover-results.png)

![S14 — Verdict card with score, confidence, gates, dimensions, and evidence](../screenshots/14-verdict-card.png)

![S15 — Verdict challenge submission and outcome](../screenshots/15-challenge.png)

![S16 — What-If adjustment recorded as version 2](../screenshots/16-what-if-version-2.png)

![S17 — Insufficient evidence verdict and missing evidence reason](../screenshots/17-insufficient-evidence.png)

![S18 — Trace view showing recorded run and steps](../screenshots/18-trace.png)

![S19 — AgenticOps dashboard with prototype metrics and caveats](../screenshots/19-agentops-dashboard.png)

![S20 — Drift report with timestamp and verdict distribution](../screenshots/20-drift-report.png)

![S21 — Retrieval quality result with seed-corpus warning](../screenshots/21-retrieval-result.png)

![S22 — M10t fine-tuning comparison with fixture-results caveat](../screenshots/22-finetuning-comparison.png)
