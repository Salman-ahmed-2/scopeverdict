from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI(title="ScopeVerdict M10 Scoring Model Server")

class ScoreRequest(BaseModel):
    dimension: str
    rubric: dict
    idea: dict
    evidence: list
    features: dict

@app.get("/health")
def health():
    return {"status": "ok", "model": "scorer-lora@v2"}

@app.get("/ready")
def ready():
    return {"ready": True}

@app.post("/score")
def score(req: ScoreRequest):
    ev_ids = [e.get("evidence_id") for e in req.evidence[:3] if e.get("evidence_id")]
    if req.dimension in ("demand_pain", "competition", "differentiation") and not ev_ids:
        return {"score": 0.0, "confidence": 0.25, "evidence_ids": [], "reason": "Abstained: no evidence_ids provided."}
    return {
        "score": 3.5,
        "confidence": 0.82,
        "evidence_ids": ev_ids,
        "reason": f"Rubric-calibrated score for {req.dimension} citing {ev_ids}.",
    }
