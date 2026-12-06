# Colab M10 QLoRA training pack

This folder contains a Google Colab notebook to train a **prototype** six-dimension
M10 scorer adapter. Training is not performed in the repository. You need a
Colab GPU runtime, internet access, and genuine human labels.

## Upload your labels from your computer

Open [colab_train_m10.ipynb](./colab_train_m10.ipynb) in Google Colab and run
the cells in order. When the data cell opens a file picker, select your local
`.jsonl` labels file. Upload exactly one file; Kaggle credentials and a Kaggle
dataset are not needed. Keep the labels private and do not commit them to Git.

Follow the [labeling guide](../jobs/finetune/LABELING_GUIDE.md); labels must
come from human review, not generated scores.

Minimum enforced by the notebook:

- 300 training rows and at least 60 held-out, human-reviewed evaluation rows;
- all six M10 dimensions in both splits;
- training rows cover scores 0, 1, 2, 3, 4, and 5;
- no `idea_id` appears in both splits;
- valid cited evidence IDs and absolute HTTP(S) source URLs.

Keep all six dimensions for an idea in the same split. The notebook checks
structure but cannot establish that labels or evidence are true.

## Training and output

Select a Colab GPU runtime, then run all cells. The notebook validates the
uploaded file, downloads
[`Qwen/Qwen2.5-1.5B-Instruct`](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct),
trains QLoRA on the training split, and evaluates generated JSON scores against
the held-out split.

The final cell creates `scorer-lora-m10.zip` under `/content` and starts a
browser download. It contains the LoRA adapter, tokenizer, actual holdout
predictions and metrics, and `training_metadata.json`. The adapter is **not** a
standalone full model: it must be loaded with the exact base model ID recorded
in the metadata.

## Optional public raw-data source (not M10 labels)

[Funding Successful Projects on Kickstarter](https://www.kaggle.com/datasets/codename007/funding-successful-projects)
contains Kickstarter project metadata and a funding-success target. It can
support a separate funding-success prediction experiment, but it does **not**
provide ScopeVerdict's six 0–5 dimension labels, reviewer rationale, or
evidence records in the required schema. Its Kaggle page reports an
"Other (specified in description)" license; inspect the dataset terms before
reuse. Do not feed its funding-success target into this M10 notebook as if it
were a human rubric score. Using it for M10 would require independent human
relabeling against the project rubric and valid evidence citations.

The historical `eval/finetune/benchmark_results.json` is not a training set
or a model checkpoint; it explicitly marks its results as unverified.

## Important limitations

- The notebook does not create, infer, or repair labels.
- Meeting structural minimums does not establish that labels are accurate,
  representative, legally reusable, or sufficient for generalization.
- The included small held-out set gives only a preliminary evaluation.
- QLoRA behavior and dependency compatibility must be confirmed in the actual
  Colab runtime. This notebook does not claim that training has already run.
- Do not upload secrets or private data to a public dataset.
