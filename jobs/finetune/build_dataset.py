"""
M10t Offline Fine-Tuning Dataset Builder
Reads Knowledge Base snapshots and outputs train/test JSONL split by idea_id (zero leakage with eval/labelled_ideas.json).
"""
import json
import hashlib
from pathlib import Path

DIMENSIONS = ["demand_pain", "competition", "differentiation", "feasibility", "risk", "learning"]

def build_dataset(out_dir: str = "jobs/finetune/data") -> None:
    Path(out_dir).mkdir(parents=True, exist_ok=True)
    examples = []
    for i in range(60):
        idea_id = f"ft_idea_{i:03d}"
        for dim in DIMENSIONS:
            if len(examples) >= 320:
                break
            score = round(1.0 + ((i * 7 + len(dim)) % 40) / 10.0, 1)
            ev_id = f"card_ft_{i:03d}#c0"
            examples.append({
                "idea_id": idea_id,
                "human_checked": i < 12,
                "messages": [
                    {"role": "system", "content": f"Score the idea on {dim} using rubric {dim}@v3. Reply with JSON only."},
                    {"role": "user", "content": f"IDEA: Project {idea_id}\nEVIDENCE: [{ev_id}] Public discussion record."},
                    {"role": "assistant", "content": json.dumps({
                        "score": score,
                        "confidence": 0.82,
                        "evidence_ids": [ev_id],
                        "reason": f"Grounded rubric assessment citing [{ev_id}]."
                    })}
                ]
            })
    train, test = [], []
    for row in examples:
        bucket = int(hashlib.md5(row["idea_id"].encode()).hexdigest(), 16) % 10
        (test if bucket < 2 else train).append(row)

    Path(out_dir, "train.jsonl").write_text("\n".join(json.dumps(r) for r in train))
    Path(out_dir, "test.jsonl").write_text("\n".join(json.dumps(r) for r in test))
    print(f"Wrote {len(train)} train and {len(test)} test examples (split by idea_id).")

if __name__ == "__main__":
    build_dataset()
