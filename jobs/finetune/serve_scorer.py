"""HTTP inference service for the ScopeVerdict QLoRA adapter."""

import json
import math
import os
import re
import threading
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Literal

import torch
from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field
from peft import PeftModel
from transformers import AutoModelForCausalLM, AutoTokenizer

BASE_MODEL_ID = os.environ.get(
    "SCORER_BASE_MODEL",
    "Qwen/Qwen2.5-1.5B-Instruct",
)
ADAPTER_PATH = Path(os.environ.get("SCORER_ADAPTER_PATH", "model/scorer-lora-m10"))
MAX_NEW_TOKENS = int(os.environ.get("SCORER_MAX_NEW_TOKENS", "192"))
GENERATION_LOCK = threading.Lock()


class ScoreRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    dimension: Literal[
        "demand_pain",
        "competition",
        "differentiation",
        "feasibility",
        "risk",
        "learning",
    ]
    rubric: dict[str, Any]
    idea: dict[str, Any]
    evidence: list[dict[str, Any]]
    features: dict[str, Any] = Field(default_factory=dict)


class ScoreResponse(BaseModel):
    score: float = Field(ge=0, le=5)
    confidence: float = Field(ge=0, le=1)
    evidence_ids: list[str]
    reason: str = Field(min_length=1)


def load_scorer(adapter_path: Path = ADAPTER_PATH) -> tuple[Any, Any]:
    if not adapter_path.is_dir():
        raise FileNotFoundError(
            f"Adapter directory not found: {adapter_path}. Extract scorer-lora-m10.zip "
            "and set SCORER_ADAPTER_PATH to the extracted directory."
        )

    config_path = adapter_path / "adapter_config.json"
    weights_path = adapter_path / "adapter_model.safetensors"
    if not config_path.is_file() or not weights_path.is_file():
        raise FileNotFoundError(
            f"{adapter_path} must contain adapter_config.json and adapter_model.safetensors."
        )

    adapter_config = json.loads(config_path.read_text(encoding="utf-8"))
    configured_base = adapter_config.get("base_model_name_or_path")
    if configured_base and configured_base != BASE_MODEL_ID:
        raise ValueError(
            f"Adapter expects base model {configured_base!r}, but "
            f"SCORER_BASE_MODEL is {BASE_MODEL_ID!r}."
        )

    tokenizer = AutoTokenizer.from_pretrained(str(adapter_path), use_fast=True)
    base_model = AutoModelForCausalLM.from_pretrained(
        BASE_MODEL_ID,
        torch_dtype=torch.float16 if torch.cuda.is_available() else torch.float32,
        device_map="auto",
    )
    model = PeftModel.from_pretrained(base_model, str(adapter_path))
    model.eval()
    return model, tokenizer


def parse_model_output(text: str) -> dict[str, Any]:
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", text.strip(), flags=re.IGNORECASE)
    start, end = cleaned.find("{"), cleaned.rfind("}")
    if start < 0 or end <= start:
        raise ValueError("Model output did not contain a JSON object.")
    try:
        parsed = json.loads(cleaned[start : end + 1])
    except json.JSONDecodeError as error:
        raise ValueError("Model output contained invalid JSON.") from error
    if not isinstance(parsed, dict):
        raise ValueError("Model output JSON must be an object.")
    return parsed


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.model, app.state.tokenizer = load_scorer()
    yield


app = FastAPI(title="ScopeVerdict M10 Fine-Tuned Scorer", lifespan=lifespan)


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/ready")
def ready():
    loaded = getattr(app.state, "model", None) is not None
    return JSONResponse(
        status_code=200 if loaded else 503,
        content={
            "ready": loaded,
            "model": BASE_MODEL_ID,
            "adapter": str(ADAPTER_PATH),
        },
    )


@app.post("/score", response_model=ScoreResponse)
def score(req: ScoreRequest):
    model = getattr(app.state, "model", None)
    tokenizer = getattr(app.state, "tokenizer", None)
    if model is None or tokenizer is None:
        raise HTTPException(status_code=503, detail="Fine-tuned scorer is not loaded.")

    supplied_ids = [
        item["evidence_id"]
        for item in req.evidence
        if isinstance(item.get("evidence_id"), str) and item["evidence_id"]
    ]
    if req.dimension in {"demand_pain", "competition", "differentiation"} and not supplied_ids:
        return ScoreResponse(
            score=0.0,
            confidence=0.25,
            evidence_ids=[],
            reason="Abstained: no evidence_ids provided.",
        )

    evidence_text = "\n".join(
        f"[{item['evidence_id']}] ({item.get('source', 'unknown source')}) "
        f"{item.get('quote', item.get('text', ''))} {item.get('url', '')}"
        for item in req.evidence
        if item.get("evidence_id") in supplied_ids
    )
    system = (
        f"Score the idea on {req.dimension} using the supplied rubric and features. "
        "Return one JSON object with numeric score (0-5), confidence (0-1), "
        "evidence_ids (only supplied IDs), and a concise reason. Do not invent evidence.\n"
        f"RUBRIC: {json.dumps(req.rubric, ensure_ascii=False, sort_keys=True)}\n"
        f"FEATURES: {json.dumps(req.features, ensure_ascii=False, sort_keys=True)}"
    )
    user = (
        f"IDEA: {json.dumps(req.idea, ensure_ascii=False, sort_keys=True)}\n"
        f"EVIDENCE:\n{evidence_text or '(none supplied)'}"
    )
    prompt = tokenizer.apply_chat_template(
        [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
        tokenize=False,
        add_generation_prompt=True,
    )

    try:
        inputs = tokenizer(prompt, return_tensors="pt")
        input_device = model.get_input_embeddings().weight.device
        inputs = {key: value.to(input_device) for key, value in inputs.items()}
        with GENERATION_LOCK, torch.inference_mode():
            generated = model.generate(
                **inputs,
                max_new_tokens=MAX_NEW_TOKENS,
                do_sample=False,
                pad_token_id=tokenizer.eos_token_id,
            )
        new_tokens = generated[0][inputs["input_ids"].shape[1] :]
        output = tokenizer.decode(new_tokens, skip_special_tokens=True)
        parsed = parse_model_output(output)
    except (ValueError, RuntimeError, TypeError) as error:
        raise HTTPException(status_code=502, detail=f"Scorer inference failed: {error}") from error

    predicted_score = parsed.get("score")
    confidence = parsed.get("confidence")
    reason = parsed.get("reason")
    if (
        isinstance(predicted_score, bool)
        or not isinstance(predicted_score, (int, float))
        or not math.isfinite(predicted_score)
        or not 0 <= predicted_score <= 5
    ):
        raise HTTPException(status_code=502, detail="Scorer returned an invalid score.")
    if (
        isinstance(confidence, bool)
        or not isinstance(confidence, (int, float))
        or not math.isfinite(confidence)
        or not 0 <= confidence <= 1
    ):
        raise HTTPException(status_code=502, detail="Scorer returned invalid confidence.")
    if not isinstance(reason, str) or not reason.strip():
        raise HTTPException(status_code=502, detail="Scorer returned no rationale.")

    raw_ids = parsed.get("evidence_ids")
    if not isinstance(raw_ids, list) or any(not isinstance(item, str) for item in raw_ids):
        raise HTTPException(status_code=502, detail="Scorer returned invalid evidence IDs.")
    allowed_ids = set(supplied_ids)
    cited_ids = list(dict.fromkeys(item for item in raw_ids if item in allowed_ids))

    return ScoreResponse(
        score=float(predicted_score),
        confidence=float(confidence),
        evidence_ids=cited_ids,
        reason=reason.strip(),
    )
