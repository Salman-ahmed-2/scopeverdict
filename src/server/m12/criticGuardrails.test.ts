import test from 'node:test';
import assert from 'node:assert/strict';
import { checkBudgetApprovalRequired, evaluateSkepticChallenge } from '../m12/criticGuardrails';
import { scoreDimensionWithModel } from '../m10/scoringModel';
import type { EvidenceItem, StudentProfile } from '../schemas/contracts';

const profile: StudentProfile = {
  user_id: 'u_critic',
  skills: ['python', 'react'],
  hours_per_week: 10,
  weeks_available: 12,
  team_size: 2,
  compute: 'laptop',
  goal: 'portfolio',
  interests: ['devtools'],
};

test('M12 Critic rejects unsupported objections and accepts evidence-backed objections', async () => {
  const evidence: EvidenceItem[] = [
    {
      evidence_id: 'card_anc_02_0#c0',
      card_id: 'card_anc_02_0',
      card_name: 'PgExplain Regression Guard',
      quote: 'Slow SQL queries only surface after production traffic spikes.',
      source: 'hackernews',
      url: 'https://example.invalid/hn/1',
      retrieved_at: '2026-11-27T00:00:00.000Z',
    },
  ];

  const unsupported = await evaluateSkepticChallenge(
    'competition',
    'Unrelated fabricated claim with zero citations.',
    ['nonexistent_card#c99'],
    evidence
  );
  assert.equal(unsupported.accepted, false);

  const supported = await evaluateSkepticChallenge(
    'demand_pain',
    'Existing threads already note slow SQL queries.',
    ['card_anc_02_0#c0'],
    evidence
  );
  assert.equal(supported.accepted, true);
});

test('M12 budget gate triggers approval when projected cost exceeds budget cap', () => {
  const gate = checkBudgetApprovalRequired(0.02, 0.22, 0.15);
  assert.equal(gate.required, true);
  assert.equal(gate.projectedTotalUsd, 0.24);
});

test('M10 scorer retries invalid JSON once and abstains on empty evidence', async () => {
  const abstained = await scoreDimensionWithModel({
    dimension: 'demand_pain',
    ideaTitle: 'Empty Evidence Idea',
    ideaSummary: 'No evidence available',
    ideaProblem: 'Unknown problem',
    profile,
    evidence: [],
    features: { n_sources: 0 },
    suggestedScore: 4.0,
    suggestedConfidence: 0.9,
    suggestedReason: 'Should abstain',
  });
  assert.equal(abstained.score.score, 0);
  assert.ok(abstained.score.confidence < 0.5);

  const retried = await scoreDimensionWithModel({
    dimension: 'feasibility',
    ideaTitle: 'Valid Idea',
    ideaSummary: 'Fits hours',
    ideaProblem: 'Clear problem',
    profile,
    evidence: [
      {
        evidence_id: 'card_anc_01_0#c0',
        card_id: 'card_anc_01_0',
        quote: 'Kubecost dashboards miss per-PR cost spikes.',
        source: 'hackernews',
        url: 'https://example.invalid/1',
        retrieved_at: '2026-11-27T00:00:00.000Z',
      },
    ],
    features: { hours_ratio: 0.5 },
    suggestedScore: 4.2,
    suggestedConfidence: 0.85,
    suggestedReason: 'Fits student hours cleanly [card_anc_01_0#c0].',
    simulateInvalidJsonOnce: true,
  });
  assert.equal(retried.retries, 1);
  assert.equal(retried.score.score, 4.2);
});
