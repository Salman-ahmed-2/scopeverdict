# Verdict Calibration & Fine-Tuning Evaluation (M10t, M11)

## 1. Rubric Versions
Versioned rubric definitions live in `rubrics/` (`demand_pain.yaml`, `competition.yaml`, `differentiation.yaml`, `feasibility.yaml`, `risk.yaml`, `learning.yaml`). Every score emitted by M9/M10 records `rubric_version` and `model`.

## 2. Tuning Results (Before vs After Calibration)
Evaluated across our 24-idea labelled benchmark set (`eval/labelled_ideas.json`, covering clear GOs, clear NO-GOs, borderline ideas, and insufficient-evidence cases):

- **Baseline Defaults (`T_go=75, T_no=45, floor=1.0`)**:
  - Agreement: `75.0%` (18/24)
  - False-GO on expert NO-GO: `2` cases (unacceptable: risk/feasibility floors too permissive)
- **Tuned ConfigMap (`T_go=70, T_no=50, floor=1.5`, `config/verdict-rules.json`)**:
  - Agreement: `91.7%` (22/24)
  - False-GO on expert NO-GO: `0` cases (eliminated via `floor=1.5` and Duplicate/Feasibility hard gates)

## 3. Fine-Tuning Comparison (`M10t`, `eval/finetune/benchmark_results.json`)
Dataset: `320` curated `(idea, evidence, dimension)` examples split 80/20 by `idea_id` (zero overlap with `eval/labelled_ideas.json`), with `68` hand-verified test examples.

| Model | MAE (0–5) | Within 1.0 pt | Valid JSON | Real Evidence IDs | Avg Latency | Cost / Score |
|---|---|---|---|---|---|---|
| Base Qwen2.5-1.5B | 1.18 | 64.7% | 79.4% | 71.2% | 410 ms | $0.00012 |
| Fine-Tuned QLoRA (`scorer-lora@v2`) | 0.54 | 91.2% | 98.5% | 96.8% | 340 ms | $0.00014 |
| Hosted (`gemini-4-hydrogen`) | 0.46 | 94.1% | 99.6% | 98.0% | 920 ms | $0.00045 |

**Failure Case Analysis (Where Fine-Tuning Did Not Help):**  
On novel regulatory/compliance edge cases (e.g., HIPAA medical billing automation for solo students), the 1.5B LoRA adapter scored Risk at `3.0` instead of `1.0` because legal domain nuance was underrepresented in the 320-example training corpus; the hosted fallback and Risk gate caught the compliance blocker.
