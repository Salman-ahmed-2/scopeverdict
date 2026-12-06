"""Build a training set and human-reviewed evaluation set from labelled JSONL."""

import argparse
import json
from datetime import datetime
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

DIMENSIONS = {
    "demand_pain",
    "competition",
    "differentiation",
    "feasibility",
    "risk",
    "learning",
}
MIN_TRAIN_EXAMPLES = 300
MIN_REVIEWED_EXAMPLES = 60


def _read_examples(path: Path) -> list[dict[str, Any]]:
    examples = []
    with path.open(encoding="utf-8") as source:
        for line_number, line in enumerate(source, start=1):
            if not line.strip():
                continue
            try:
                row = json.loads(line)
            except json.JSONDecodeError as error:
                raise ValueError(f"{path}:{line_number}: invalid JSON: {error.msg}") from error
            if not isinstance(row, dict):
                raise ValueError(f"{path}:{line_number}: each row must be a JSON object")
            examples.append(row)
    return examples


def _validate_example(row: dict[str, Any], index: int) -> None:
    prefix = f"example {index}"
    idea_id = row.get("idea_id")
    if not isinstance(idea_id, str) or not idea_id.strip():
        raise ValueError(f"{prefix}: idea_id must be a non-empty string")
    dimension = row.get("dimension")
    if not isinstance(dimension, str) or dimension not in DIMENSIONS:
        raise ValueError(f"{prefix}: dimension must be one of {sorted(DIMENSIONS)}")
    idea = row.get("idea")
    if not ((isinstance(idea, str) and idea.strip()) or (isinstance(idea, dict) and idea)):
        raise ValueError(f"{prefix}: idea must be a non-empty string or object")
    score = row.get("score")
    if isinstance(score, bool) or not isinstance(score, (int, float)) or not 0 <= score <= 5:
        raise ValueError(f"{prefix}: score must be a number from 0 to 5")
    confidence = row.get("confidence")
    if (
        isinstance(confidence, bool)
        or not isinstance(confidence, (int, float))
        or not 0 <= confidence <= 1
    ):
        raise ValueError(f"{prefix}: confidence must be a number from 0 to 1")
    if not isinstance(row.get("reason"), str) or not row["reason"].strip():
        raise ValueError(f"{prefix}: reason must be a non-empty string")
    evidence = row.get("evidence")
    if not isinstance(evidence, list) or not evidence:
        raise ValueError(f"{prefix}: at least one evidence item is required")
    evidence_by_id = {}
    for item in evidence:
        if not isinstance(item, dict):
            raise ValueError(f"{prefix}: evidence items must be objects")
        evidence_id = item.get("evidence_id")
        source = item.get("source")
        url = item.get("url")
        parsed_url = urlsplit(url) if isinstance(url, str) else None
        if (
            not isinstance(evidence_id, str)
            or not evidence_id.strip()
            or not isinstance(source, str)
            or not source.strip()
            or parsed_url is None
            or parsed_url.scheme not in {"http", "https"}
            or not parsed_url.hostname
        ):
            raise ValueError(f"{prefix}: evidence requires an ID, source, and absolute HTTP(S) URL")
        evidence_by_id[evidence_id] = item
    evidence_ids = row.get("evidence_ids")
    if (
        not isinstance(evidence_ids, list)
        or not evidence_ids
        or any(not isinstance(evidence_id, str) for evidence_id in evidence_ids)
        or len(set(evidence_ids)) != len(evidence_ids)
        or any(evidence_id not in evidence_by_id for evidence_id in evidence_ids)
    ):
        raise ValueError(f"{prefix}: evidence_ids must uniquely refer to supplied evidence items")

    if row.get("human_reviewed") is True:
        if not isinstance(row.get("reviewer_id"), str) or not row["reviewer_id"].strip():
            raise ValueError(f"{prefix}: reviewed examples require reviewer_id")
        reviewed_at = row.get("reviewed_at")
        if not isinstance(reviewed_at, str) or not reviewed_at.strip():
            raise ValueError(f"{prefix}: reviewed examples require reviewed_at")
        try:
            datetime.fromisoformat(reviewed_at.replace("Z", "+00:00"))
        except ValueError as error:
            raise ValueError(f"{prefix}: reviewed_at must be an ISO 8601 timestamp") from error
    elif row.get("human_reviewed") is not False:
        raise ValueError(f"{prefix}: human_reviewed must be an explicit boolean")


def _to_training_record(row: dict[str, Any]) -> dict[str, Any]:
    evidence_text = "\n".join(
        f"[{item['evidence_id']}] {item.get('quote', '')} ({item['url']})"
        for item in row["evidence"]
        if item["evidence_id"] in row["evidence_ids"]
    )
    idea = row.get("idea")
    if not isinstance(idea, str):
        idea = json.dumps(idea, ensure_ascii=False, sort_keys=True)
    answer = {
        "score": row["score"],
        "confidence": row["confidence"],
        "evidence_ids": row["evidence_ids"],
        "reason": row["reason"],
    }
    return {
        "idea_id": row["idea_id"],
        "dimension": row["dimension"],
        "human_reviewed": row["human_reviewed"],
        "messages": [
            {
                "role": "system",
                "content": (
                    f"Score the idea on {row['dimension']} using its rubric. "
                    "Reply with JSON only and cite only supplied evidence IDs."
                ),
            },
            {
                "role": "user",
                "content": f"IDEA: {idea}\nEVIDENCE:\n{evidence_text}",
            },
            {"role": "assistant", "content": json.dumps(answer, ensure_ascii=False)},
        ],
    }


def build_dataset(input_path: Path, out_dir: Path) -> tuple[int, int]:
    examples = _read_examples(input_path)
    seen = set()
    for index, row in enumerate(examples, start=1):
        _validate_example(row, index)
        key = (row["idea_id"], row["dimension"])
        if key in seen:
            raise ValueError(f"example {index}: duplicate idea_id/dimension pair {key}")
        seen.add(key)

    reviewed = [row for row in examples if row["human_reviewed"]]
    training = [row for row in examples if not row["human_reviewed"]]
    if len(training) < MIN_TRAIN_EXAMPLES:
        raise ValueError(
            f"need at least {MIN_TRAIN_EXAMPLES} unreviewed training examples; found {len(training)}"
        )
    if len(reviewed) < MIN_REVIEWED_EXAMPLES:
        raise ValueError(
            f"need at least {MIN_REVIEWED_EXAMPLES} human-reviewed evaluation examples; found {len(reviewed)}"
        )

    training_ideas = {row["idea_id"] for row in training}
    reviewed_ideas = {row["idea_id"] for row in reviewed}
    overlap = training_ideas & reviewed_ideas
    if overlap:
        raise ValueError(
            "an idea_id cannot appear in both training and human-reviewed evaluation sets: "
            + ", ".join(sorted(overlap)[:10])
        )
    if {row["dimension"] for row in training} != DIMENSIONS:
        raise ValueError("training examples must cover all six scoring dimensions")
    if {int(row["score"]) for row in training} != set(range(6)):
        raise ValueError("training examples must cover every integer score level from 0 to 5")
    if {row["dimension"] for row in reviewed} != DIMENSIONS:
        raise ValueError("human-reviewed evaluation examples must cover all six dimensions")

    out_dir.mkdir(parents=True, exist_ok=True)
    for name, rows in (("train.jsonl", training), ("test.jsonl", reviewed)):
        records = [_to_training_record(row) for row in rows]
        content = "".join(json.dumps(record, ensure_ascii=False) + "\n" for record in records)
        (out_dir / name).write_text(content, encoding="utf-8")
    return len(training), len(reviewed)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Build training and evaluation JSONL from reviewed, evidence-backed labels."
    )
    parser.add_argument("--input", type=Path, required=True, help="Input labelled JSONL")
    parser.add_argument("--out-dir", type=Path, default=Path("jobs/finetune/data"))
    args = parser.parse_args()
    train_count, test_count = build_dataset(args.input, args.out_dir)
    print(
        f"Wrote {train_count} training and {test_count} human-reviewed evaluation examples."
    )


if __name__ == "__main__":
    main()
