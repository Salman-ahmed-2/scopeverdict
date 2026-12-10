# Semester Project Demo Rubric

**Total: 250 marks (10 absolutes)**

Student 1: ______________________ Student 2: ______________________ Group: ______ Section: ______

*Name & Roll Number Required.*

---

## A. Web interface, gateway, profile and cache (M1, M2) (30 marks)

| Criterion | Marks | Self eval marks | TA marks |
|---|:---:|:---:|:---:|
| Sign up, log in and save a profile (U1); the profile is editable and a change visibly alters later recommendations | 6 | | |
| Gateway is the only entrance; API address set at runtime; bad input rejected and rate limit shown working | 5 | | |
| Live view of the agents (U3): running agent, tool calls and spend shown as they happen | 5 | | |
| History and comparison (U9): past ideas and versions listed; two ideas compared on all six dimensions | 5 | | |
| Postgres with migrations; backend layered into routes, services and repositories | 5 | | |
| Redis cache: key includes profile and rubric versions; a cache hit is visible in the interface or trace | 4 | | |
| **Section total** | **30** | | |

## B. Orchestrator and agents (M3, M8, M9) (30 marks)

| Criterion | Marks | Self eval marks | TA marks |
|---|:---:|:---:|:---:|
| Discover (U2): a profile gives a ranked list of ideas, each with a verdict and a short reason; Ideator, Gap Analyst and Skeptic debate for a limited number of rounds | 7 | | |
| Every proposed idea cites its gap evidence; an idea defeated by the Skeptic with evidence is dropped (shown) | 4 | | |
| Validate (U5): the system asks only clarifying questions that change the result, then shows the verdict card | 4 | | |
| Four scorers run in parallel (demand and pain, competition and differentiation, feasibility, risk), each with its own rubric, tools and output schema | 6 | | |
| Every score cites evidence ids; a scorer with no evidence abstains instead of guessing | 3 | | |
| Orchestrator is a testable state machine with retries and timeouts | 3 | | |
| Budget: the run stops at the limit and asks the user to approve or decline a deep search (U4) | 2 | | |
| After a change (for example a what-if), only the affected steps are re-run | 1 | | |
| **Section total** | **30** | | |

## C. Data collection and tool layer (M4, M5) (25 marks)

| Criterion | Marks | Self eval marks | TA marks |
|---|:---:|:---:|:---:|
| At least 3 sources collected by scout agents, on a schedule (CronJob) and on demand | 7 | | |
| Per-source rate limits and failure handling: one failing source does not stop the others (shown) | 4 | | |
| Tool layer is the single exit to the internet; domain allow-list and robots.txt respected | 5 | | |
| Sanitiser strips instructions aimed at models from fetched text, shown on an example | 3 | | |
| NetworkPolicy test: other pods cannot reach the internet and the tool layer can | 3 | | |
| Tool-layer cache and rate limits visible | 3 | | |
| **Section total** | **25** | | |

## D. Knowledge base and niche analysis (M6, M6i, M7) (30 marks)

| Criterion | Marks | Self eval marks | TA marks |
|---|:---:|:---:|:---:|
| At least 1,500 idea cards from at least 3 sources, with counts shown | 6 | | |
| Ingestion is repeatable: a re-run adds no duplicate cards | 3 | | |
| Hybrid search with reranking and filters by date, source and niche, demonstrated | 5 | | |
| Every piece of evidence has a card id that links back to its source | 3 | | |
| Retrieval quality measured on at least 20 hand-written queries, with results reported | 4 | | |
| Freshness and coverage tracking shown | 2 | | |
| Niche analyst: named niches with monthly time series, labelled rising, flat or saturated | 4 | | |
| List of gaps produced and used by the idea generator and validation agents | 3 | | |
| **Section total** | **30** | | |

## E. Fine-tuned scoring model (M10, M10t) (20 marks)

| Criterion | Marks | Self eval marks | TA marks |
|---|:---:|:---:|:---:|
| Training data of at least 300 examples in the repository, with at least 60 checked by hand | 4 | | |
| Fine-tuning pipeline reproducible: scripts and documented commands, LoRA or QLoRA, settings reported | 4 | | |
| Fine-tuned 1B to 3B model served in its own container and used by the scorers | 4 | | |
| Fallback to a hosted model works when the local model is unavailable (shown) | 2 | | |
| Comparison table of base, fine-tuned and hosted models against hand labels, with a clear conclusion | 4 | | |
| One case where fine-tuning did not help, explained honestly | 2 | | |
| **Section total** | **20** | | |

## F. Verdict engine and decision design (M11) (35 marks)

| Criterion | Marks | Self eval marks | TA marks |
|---|:---:|:---:|:---:|
| Plain code with no LLM; the same input gives the same output; rules held in a ConfigMap | 4 | | |
| Verdict card (U6) shows the verdict, gates, six scores with evidence links, weights, confidence and stability | 4 | | |
| Each hard gate (evidence, feasibility, risk, duplicate) demonstrated; a failed gate gives the stated verdict and reason | 5 | | |
| Weights by goal, weighted score, thresholds and floor applied correctly; the group's worked example reproduced by the engine | 5 | | |
| Low confidence gives INSUFFICIENT EVIDENCE and says what was missing (U10) | 3 | | |
| Sensitivity check shown: BORDERLINE with what flips the verdict | 3 | | |
| "What would make this GO" (U7): smallest change found, applied, and a version 2 computed by the engine | 4 | | |
| Thresholds tuned on the group's own labelled set, with before and after confusion matrix and justified changes | 3 | | |
| Unit tests for gates, threshold edges, sensitivity and what-if, run live | 4 | | |
| **Section total** | **35** | | |

## G. Critic and guardrails (M12) (10 marks)

| Criterion | Marks | Self eval marks | TA marks |
|---|:---:|:---:|:---:|
| Challenge (U8): the critic re-checks a claim against its evidence, then defends or removes it, and the score changes as specified | 4 | | |
| Claim check: an unsupported claim is blocked | 2 | | |
| Injection defence: an instruction planted in a fetched page is treated as data and the action appears in the trace | 3 | | |
| Input rail and approval above budget work | 1 | | |
| **Section total** | **10** | | |

## H. AgenticOps (M13) (20 marks)

| Criterion | Marks | Self eval marks | TA marks |
|---|:---:|:---:|:---:|
| Tracing per run: agent steps, tool calls, tokens and cost; one trace opened live | 6 | | |
| Budgets enforced: a per-run limit stops the run | 3 | | |
| Prompt and rubric registry with versions; the version in use appears in a trace or cache key | 3 | | |
| Evaluation harness runs and reports results | 4 | | |
| Drift report shown and dashboard live | 4 | | |
| **Section total** | **20** | | |

## I. Platform: GitHub, CI/CD, Docker and Kubernetes (M14) (30 marks)

| Criterion | Marks | Self eval marks | TA marks |
|---|:---:|:---:|:---:|
| GitHub: protected main, pull requests with required checks, and the merge-conflict pull request shown | 5 | | |
| GitHub Actions on every pull request: a green and a failing run shown | 5 | | |
| Jenkins delivery after merge or nightly: a green and a failing run shown | 4 | | |
| One Docker image per module, built by the pipeline | 3 | | |
| Whole system on Kubernetes: all pods running, one container per module, Services, ConfigMaps and Secrets (no keys in the repository) | 7 | | |
| Rolling update and rollback shown live | 3 | | |
| Resource requests and limits set from measurements; health probes configured | 2 | | |
| A fresh cluster reaches a working system by following the README | 1 | | |
| **Section total** | **30** | | |

## J. Teamwork, submission and instructions followed (20 marks)

| Criterion | Marks | Self eval marks | TA marks |
|---|:---:|:---:|:---:|
| Repository opens for the markers and the README starts the system | 4 | | |
| Commits and pull requests from both members; contribution table signed by both and matches the git history | 4 | | |
| Report PDF within 10 pages with the required sections; screenshots have one-line captions | 4 | | |
| AI-usage log and at least 3 design decision records | 3 | | |
| Rules followed: official APIs only, robots.txt and rate limits respected, no private data, no committed keys | 2 | | |
| Both members answer questions on any part of the system, and both take part in the demo | 3 | | |
| **Section total** | **20** | | |

---

**Total before deductions: 250**

## Deductions

| # | Deduction | Marks |
|:---:|---|:---:|
| 1 | Repository changed after the due date: any commit, push, merged pull request or edited file in the repository after the deadline (the submitted state is what counts) | -10 |
| 2 | Forced changes after the due date to hide it: force-push, rewritten history, backdated author or committer dates, or deleting and re-creating the repository or a branch. This replaces deduction 1 and is not added to it | -50 |
| 3 | Paid API or paid service used anywhere in the system (including paid hosted language models, embeddings or data APIs); free tiers and local models are fine | -15 |
| 4 | Not running on Kubernetes at the demo (plain docker run or Docker Compose only) | -40 |
| 5 | Results, traces, evaluation numbers or screenshots that are not from the group's own runs (faked, copied or hard-coded) | -50 |
| 6 | Plagiarism: code or report copied from another group or any other source (no plagiarism policy) | -250 |
| 7 | The verdict is produced by a language model instead of the verdict engine (M11) | -25 |
| 8 | API keys, passwords or tokens committed to the repository | -15 |
| 9 | Data collected against the rules: sites that disallow it, robots.txt or rate limits ignored, or private data kept | -20 |
| 10 | A member with no meaningful commits or pull requests, or who cannot explain the system at all (applied to that member only) | -30 |

**Deductions applied:** ______

**Final marks [250]:** ______

**TA comments:**

&nbsp;

&nbsp;
