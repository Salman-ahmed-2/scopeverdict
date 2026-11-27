# Issue 11: Fine-Tuning Pipeline & Verdict Calibration (M10t, M13)

## Metadata
- Issue ID: ISSUE-11
- Priority: P1 (High)
- Module: M10t, M13
- Suggested Branch: `feature/m10t/qlora-and-eval`
- Dependencies: ISSUE-04, ISSUE-07
- Estimated Complexity: Medium

## Objective
Create `jobs/finetune/` dataset builder (320 examples split by `idea_id`, 68 human-verified), QLoRA PEFT/TRL training script, GGUF export/serving template, `eval/labelled_ideas.json` (24 ideas), and base vs fine-tuned vs hosted comparison benchmark.
