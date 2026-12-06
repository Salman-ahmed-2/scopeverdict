import json
import tempfile
import unittest
from pathlib import Path

from build_dataset import build_dataset


DIMENSIONS = [
    "demand_pain",
    "competition",
    "differentiation",
    "feasibility",
    "risk",
    "learning",
]


def example(idea_id: str, index: int, reviewed: bool) -> dict:
    dimension = DIMENSIONS[index % len(DIMENSIONS)]
    score = index % 6
    row = {
        "idea_id": idea_id,
        "dimension": dimension,
        "score": score,
        "confidence": 0.75,
        "evidence_ids": [f"{idea_id}#c0"],
        "reason": "Example label for dataset-builder tests.",
        "idea": "A test-only idea.",
        "evidence": [
            {
                "evidence_id": f"{idea_id}#c0",
                "quote": "Test-only evidence.",
                "source": "test",
                "url": "https://example.invalid/evidence",
            }
        ],
        "human_reviewed": reviewed,
    }
    if reviewed:
        row["reviewer_id"] = "test-reviewer"
        row["reviewed_at"] = "2026-01-01T00:00:00Z"
    return row


class BuildDatasetTests(unittest.TestCase):
    def write_input(self, path: Path, rows: list[dict]) -> None:
        path.write_text(
            "".join(json.dumps(row) + "\n" for row in rows),
            encoding="utf-8",
        )

    def test_builds_non_overlapping_training_and_reviewed_sets(self) -> None:
        rows = [example(f"train-{i}", i, False) for i in range(300)]
        rows.extend(example(f"review-{i}", i, True) for i in range(60))
        with tempfile.TemporaryDirectory() as temp_dir:
            root = Path(temp_dir)
            input_path = root / "labels.jsonl"
            out_dir = root / "output"
            self.write_input(input_path, rows)

            train_count, test_count = build_dataset(input_path, out_dir)

            self.assertEqual((train_count, test_count), (300, 60))
            train = [json.loads(line) for line in (out_dir / "train.jsonl").read_text().splitlines()]
            test = [json.loads(line) for line in (out_dir / "test.jsonl").read_text().splitlines()]
            self.assertTrue(all(not row["human_reviewed"] for row in train))
            self.assertTrue(all(row["human_reviewed"] for row in test))
            self.assertFalse({row["idea_id"] for row in train} & {row["idea_id"] for row in test})

    def test_rejects_review_flags_without_reviewer_metadata(self) -> None:
        row = example("reviewed-idea", 0, True)
        row.pop("reviewer_id")
        with self.assertRaisesRegex(ValueError, "reviewer_id"):
            with tempfile.TemporaryDirectory() as temp_dir:
                root = Path(temp_dir)
                input_path = root / "labels.jsonl"
                self.write_input(input_path, [row])
                build_dataset(input_path, root / "output")

    def test_rejects_idea_leakage_between_sets(self) -> None:
        rows = [example(f"train-{i}", i, False) for i in range(300)]
        rows.extend(example(f"review-{i}", i, True) for i in range(60))
        rows[-1]["idea_id"] = "train-0"
        rows[-1]["evidence_ids"] = ["train-0#c0"]
        rows[-1]["evidence"][0]["evidence_id"] = "train-0#c0"
        with tempfile.TemporaryDirectory() as temp_dir:
            root = Path(temp_dir)
            input_path = root / "labels.jsonl"
            self.write_input(input_path, rows)
            with self.assertRaisesRegex(ValueError, "cannot appear in both"):
                build_dataset(input_path, root / "output")


if __name__ == "__main__":
    unittest.main()
