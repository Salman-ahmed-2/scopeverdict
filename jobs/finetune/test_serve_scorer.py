import unittest
from types import SimpleNamespace

import torch
from fastapi import HTTPException

import serve_scorer


class FakeTokenizer:
    eos_token_id = 0

    def apply_chat_template(self, messages, **kwargs):
        return "prompt"

    def __call__(self, prompt, return_tensors):
        return {"input_ids": torch.tensor([[1, 2]])}

    def decode(self, tokens, skip_special_tokens):
        return (
            '{"score": 4.5, "confidence": 0.8, '
            '"evidence_ids": ["supported", "invented"], "reason": "Supported rationale."}'
        )


class FakeModel:
    def get_input_embeddings(self):
        return SimpleNamespace(weight=torch.empty(1))

    def generate(self, **kwargs):
        return torch.tensor([[1, 2, 3]])


class ScorerServiceTests(unittest.TestCase):
    def tearDown(self):
        serve_scorer.app.state.model = None
        serve_scorer.app.state.tokenizer = None

    def test_parse_json_from_code_fence(self):
        self.assertEqual(
            serve_scorer.parse_model_output('```json\n{"score": 3}\n```'),
            {"score": 3},
        )

    def test_reject_invalid_dimension(self):
        with self.assertRaises(ValueError):
            serve_scorer.ScoreRequest(
                dimension="other",
                rubric={},
                idea={},
                evidence=[],
            )

    def test_score_filters_unsupported_evidence_ids(self):
        serve_scorer.app.state.model = FakeModel()
        serve_scorer.app.state.tokenizer = FakeTokenizer()
        request = serve_scorer.ScoreRequest(
            dimension="demand_pain",
            rubric={},
            idea={"title": "Example"},
            evidence=[{"evidence_id": "supported", "quote": "A source excerpt"}],
        )

        result = serve_scorer.score(request)

        self.assertEqual(result.score, 4.5)
        self.assertEqual(result.evidence_ids, ["supported"])
        self.assertEqual(result.reason, "Supported rationale.")

    def test_demand_score_abstains_without_evidence(self):
        serve_scorer.app.state.model = FakeModel()
        serve_scorer.app.state.tokenizer = FakeTokenizer()
        request = serve_scorer.ScoreRequest(
            dimension="demand_pain",
            rubric={},
            idea={"title": "Example"},
            evidence=[],
        )

        result = serve_scorer.score(request)

        self.assertEqual(result.score, 0)
        self.assertEqual(result.evidence_ids, [])

    def test_score_rejects_invalid_generated_score(self):
        class InvalidTokenizer(FakeTokenizer):
            def decode(self, tokens, skip_special_tokens):
                return '{"score": 9, "confidence": 0.8, "evidence_ids": [], "reason": "Invalid"}'

        serve_scorer.app.state.model = FakeModel()
        serve_scorer.app.state.tokenizer = InvalidTokenizer()
        request = serve_scorer.ScoreRequest(
            dimension="feasibility",
            rubric={},
            idea={"title": "Example"},
            evidence=[],
        )

        with self.assertRaises(HTTPException) as raised:
            serve_scorer.score(request)

        self.assertEqual(raised.exception.status_code, 502)


if __name__ == "__main__":
    unittest.main()
