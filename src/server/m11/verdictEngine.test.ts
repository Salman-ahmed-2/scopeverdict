import test from 'node:test';
import assert from 'node:assert/strict';
import { applyChallengePenalty, computeVerdict } from './verdictEngine';
import type { DimensionName, DimensionScore, StudentProfile } from '../schemas/contracts';

const portfolioProfile: StudentProfile = {
  user_id: 'u_test',
  skills: ['python', 'react'],
  hours_per_week: 10,
  weeks_available: 12,
  team_size: 2,
  compute: 'laptop',
  goal: 'portfolio',
  interests: ['devtools'],
};

function makeScores(
  vals: Record<DimensionName, number>,
  confs?: Partial<Record<DimensionName, number>>
): DimensionScore[] {
  return (Object.keys(vals) as DimensionName[]).map((dim) => ({
    dimension: dim,
    score: vals[dim],
    confidence: confs?.[dim] ?? 0.85,
    evidence_ids: [`card_1#c0`],
    features: {},
    reason: `Evidence-backed reason for ${dim}.`,
    rubric_version: `${dim}@v3`,
    model: 'scorer-lora@v2',
  }));
}

test('Project.md §5.4 worked example produces 70.5 GO BORDERLINE and What-If competition 2->3 produces 73.5 STABLE GO', () => {
  const scores = makeScores({
    demand_pain: 3.5,
    competition: 2.0,
    differentiation: 3.0,
    feasibility: 4.0,
    risk: 3.5,
    learning: 4.5,
  });

  const v1 = computeVerdict({
    idea_id: 'idea_5',
    version: 1,
    run_id: 'run_test_1',
    profile: portfolioProfile,
    scores,
    n_sources: 4,
    n_platforms: 2,
    estimated_hours: 140,
    risk_blocker: null,
    exact_clone_product: null,
  });

  assert.equal(v1.score, 70.5);
  assert.equal(v1.verdict, 'GO');
  assert.equal(v1.stability, 'BORDERLINE');
  assert.equal(v1.sensitivity.runs, 14);
  assert.ok(v1.sensitivity.flipped > 0);
  assert.equal(v1.weakest_dimension, 'competition');

  const compImprovement = v1.what_would_make_go.find((w) => w.dimension === 'competition');
  assert.ok(compImprovement, 'Expected a competition what-if suggestion');
  assert.equal(compImprovement.new_score, 73.5);
  assert.equal(compImprovement.new_verdict, 'GO');
  assert.equal(compImprovement.new_stability, 'STABLE');
});

test('Hard gates enforce INSUFFICIENT_EVIDENCE, feasibility NO-GO, risk NO-GO, and duplicate NO-GO', () => {
  const highScores = makeScores({
    demand_pain: 4.5,
    competition: 4.5,
    differentiation: 4.5,
    feasibility: 4.5,
    risk: 4.5,
    learning: 4.5,
  });

  const thinEvidence = computeVerdict({
    idea_id: 'i1',
    version: 1,
    run_id: 'r1',
    profile: portfolioProfile,
    scores: highScores,
    n_sources: 2,
    n_platforms: 1,
    estimated_hours: 100,
    risk_blocker: null,
    exact_clone_product: null,
  });
  assert.equal(thinEvidence.gates.evidence, 'fail');
  assert.equal(thinEvidence.verdict, 'INSUFFICIENT_EVIDENCE');

  const overHours = computeVerdict({
    idea_id: 'i2',
    version: 1,
    run_id: 'r2',
    profile: portfolioProfile,
    scores: highScores,
    n_sources: 5,
    n_platforms: 3,
    estimated_hours: 400, // available is 240h
    risk_blocker: null,
    exact_clone_product: null,
  });
  assert.equal(overHours.gates.feasibility, 'fail');
  assert.equal(overHours.verdict, 'NO-GO');

  const riskFail = computeVerdict({
    idea_id: 'i3',
    version: 1,
    run_id: 'r3',
    profile: portfolioProfile,
    scores: highScores,
    n_sources: 5,
    n_platforms: 3,
    estimated_hours: 100,
    risk_blocker: 'HIPAA PHI compliance blocker',
    exact_clone_product: null,
  });
  assert.equal(riskFail.gates.risk, 'fail');
  assert.equal(riskFail.verdict, 'NO-GO');

  const cloneFail = computeVerdict({
    idea_id: 'i4',
    version: 1,
    run_id: 'r4',
    profile: portfolioProfile,
    scores: makeScores({
      demand_pain: 4.5,
      competition: 4.5,
      differentiation: 2.0,
      feasibility: 4.5,
      risk: 4.5,
      learning: 4.5,
    }),
    n_sources: 5,
    n_platforms: 3,
    estimated_hours: 100,
    risk_blocker: null,
    exact_clone_product: 'ExistingCloneApp',
  });
  assert.equal(cloneFail.gates.duplicate, 'fail');
  assert.equal(cloneFail.verdict, 'NO-GO');
});

test('Floor breach turns >=70 score into PIVOT and low confidence triggers INSUFFICIENT_EVIDENCE', () => {
  const floorBreachScores = makeScores({
    demand_pain: 4.8,
    competition: 1.2, // below floor 1.5
    differentiation: 4.8,
    feasibility: 4.8,
    risk: 4.8,
    learning: 4.8,
  });
  const floorRes = computeVerdict({
    idea_id: 'i5',
    version: 1,
    run_id: 'r5',
    profile: portfolioProfile,
    scores: floorBreachScores,
    n_sources: 5,
    n_platforms: 3,
    estimated_hours: 100,
    risk_blocker: null,
    exact_clone_product: null,
  });
  assert.ok(floorRes.score >= 70);
  assert.equal(floorRes.verdict, 'PIVOT');

  const lowConfScores = makeScores(
    {
      demand_pain: 4.0,
      competition: 4.0,
      differentiation: 4.0,
      feasibility: 4.0,
      risk: 4.0,
      learning: 4.0,
    },
    {
      demand_pain: 0.2,
      competition: 0.25,
      differentiation: 0.3,
      feasibility: 0.3,
      risk: 0.3,
      learning: 0.3,
    }
  );
  const abstained = computeVerdict({
    idea_id: 'i6',
    version: 1,
    run_id: 'r6',
    profile: portfolioProfile,
    scores: lowConfScores,
    n_sources: 3,
    n_platforms: 2,
    estimated_hours: 100,
    risk_blocker: null,
    exact_clone_product: null,
  });
  assert.ok(abstained.confidence < 0.5);
  assert.equal(abstained.verdict, 'INSUFFICIENT_EVIDENCE');
});

test('Challenge penalty lowers score by 0.5 and confidence by 0.1 only when accepted', () => {
  const base = makeScores({
    demand_pain: 4.0,
    competition: 3.5,
    differentiation: 3.5,
    feasibility: 4.0,
    risk: 4.0,
    learning: 4.0,
  });

  const rejected = applyChallengePenalty(base, 'competition', false);
  assert.equal(rejected.find((s) => s.dimension === 'competition')!.score, 3.5);

  const accepted = applyChallengePenalty(base, 'competition', true);
  assert.equal(accepted.find((s) => s.dimension === 'competition')!.score, 3.0);
  assert.equal(accepted.find((s) => s.dimension === 'competition')!.confidence, 0.75);
});
