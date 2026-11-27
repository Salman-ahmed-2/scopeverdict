import fs from 'node:fs';
import path from 'node:path';
import type {
  DimensionName,
  DimensionScore,
  GateStatus,
  GoalType,
  StabilityType,
  StudentProfile,
  VerdictResult,
  VerdictType,
  WhatIfSuggestion,
} from '../schemas/contracts';

export interface VerdictRulesConfig {
  versions: {
    engine: string;
    rubrics: string;
    profile_weights: string;
  };
  thresholds: {
    T_go: number;
    T_no: number;
    floor: number;
    min_confidence: number;
  };
  gates: {
    min_sources: number;
    min_platforms: number;
    feasibility_margin: number;
    duplicate_min_diff: number;
  };
  weights: Record<GoalType, Record<DimensionName, number>>;
}

const DEFAULT_CONFIG_PATH = path.resolve(process.cwd(), 'config', 'verdict-rules.json');

export function loadVerdictRulesConfig(configPath = DEFAULT_CONFIG_PATH): VerdictRulesConfig {
  const raw = fs.readFileSync(configPath, 'utf8');
  return JSON.parse(raw) as VerdictRulesConfig;
}

export interface VerdictInput {
  idea_id: string;
  version: number;
  run_id: string;
  profile: StudentProfile;
  scores: DimensionScore[];
  n_sources: number;
  n_platforms: number;
  estimated_hours: number;
  risk_blocker: string | null;
  exact_clone_product: string | null;
  config?: VerdictRulesConfig;
}

const ORDERED_DIMS: DimensionName[] = [
  'demand_pain',
  'competition',
  'differentiation',
  'feasibility',
  'risk',
  'learning',
];

const FIRST_FIVE_DIMS: DimensionName[] = [
  'demand_pain',
  'competition',
  'differentiation',
  'feasibility',
  'risk',
];

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function computeWeightedScore(
  scoreMap: Record<DimensionName, number>,
  weights: Record<DimensionName, number>
): number {
  let sum = 0;
  for (const dim of ORDERED_DIMS) {
    sum += (weights[dim] || 0) * (scoreMap[dim] || 0);
  }
  return round1(sum / 5);
}

export function computeVerdictConfidence(
  scores: DimensionScore[],
  nSources: number
): number {
  const meanConf =
    scores.reduce((acc, s) => acc + s.confidence, 0) / Math.max(1, scores.length);
  const sourceFactor = Math.min(1, nSources / 5);
  return round2(0.7 * meanConf + 0.3 * sourceFactor);
}

function evaluateCoreDecision(
  scoreMap: Record<DimensionName, number>,
  weights: Record<DimensionName, number>,
  confidence: number,
  gates: { evidence: GateStatus; feasibility: GateStatus; risk: GateStatus; duplicate: GateStatus },
  config: VerdictRulesConfig
): { verdict: VerdictType; weightedScore: number; weakest: DimensionName } {
  const weightedScore = computeWeightedScore(scoreMap, weights);

  // Weakest among the 6 dimensions (weighted or raw lowest)
  let weakest: DimensionName = 'demand_pain';
  let minVal = Infinity;
  for (const dim of ORDERED_DIMS) {
    if (scoreMap[dim] < minVal) {
      minVal = scoreMap[dim];
      weakest = dim;
    }
  }

  if (gates.evidence === 'fail') {
    return { verdict: 'INSUFFICIENT_EVIDENCE', weightedScore, weakest };
  }
  if (gates.feasibility === 'fail' || gates.risk === 'fail' || gates.duplicate === 'fail') {
    return { verdict: 'NO-GO', weightedScore, weakest };
  }
  if (confidence < config.thresholds.min_confidence) {
    return { verdict: 'INSUFFICIENT_EVIDENCE', weightedScore, weakest };
  }

  const floorBreached = FIRST_FIVE_DIMS.some(
    (dim) => scoreMap[dim] < config.thresholds.floor
  );

  if (weightedScore >= config.thresholds.T_go && !floorBreached) {
    return { verdict: 'GO', weightedScore, weakest };
  }
  if (weightedScore >= config.thresholds.T_no || floorBreached) {
    return { verdict: 'PIVOT', weightedScore, weakest };
  }
  return { verdict: 'NO-GO', weightedScore, weakest };
}

function redistributeWeights(
  baseWeights: Record<DimensionName, number>,
  targetDim: DimensionName,
  factor: number
): Record<DimensionName, number> {
  const newTarget = baseWeights[targetDim] * factor;
  const delta = baseWeights[targetDim] - newTarget; // positive if lowered, negative if raised
  const otherSum = ORDERED_DIMS.filter((d) => d !== targetDim).reduce(
    (acc, d) => acc + baseWeights[d],
    0
  );

  const next = { ...baseWeights };
  next[targetDim] = newTarget;
  for (const dim of ORDERED_DIMS) {
    if (dim !== targetDim) {
      next[dim] = baseWeights[dim] + (baseWeights[dim] / Math.max(1, otherSum)) * delta;
    }
  }
  return next;
}

export function computeVerdict(input: VerdictInput): VerdictResult {
  const config = input.config ?? loadVerdictRulesConfig();
  const baseWeights = config.weights[input.profile.goal] ?? config.weights.portfolio;

  const scoreByDim = {} as Record<DimensionName, DimensionScore>;
  const scoreMap = {} as Record<DimensionName, number>;
  for (const dim of ORDERED_DIMS) {
    const found = input.scores.find((s) => s.dimension === dim);
    if (!found) {
      throw new Error(`Missing dimension score for ${dim}`);
    }
    scoreByDim[dim] = found;
    scoreMap[dim] = found.score;
  }

  const availableHours =
    input.profile.hours_per_week * input.profile.weeks_available * input.profile.team_size;
  const maxFeasibleHours = Math.round(availableHours * config.gates.feasibility_margin);

  const evidencePass =
    input.n_sources >= config.gates.min_sources &&
    input.n_platforms >= config.gates.min_platforms;
  const feasibilityPass = input.estimated_hours <= maxFeasibleHours;
  const riskPass = !input.risk_blocker;
  const duplicatePass =
    !input.exact_clone_product ||
    scoreMap.differentiation >= config.gates.duplicate_min_diff;

  const gates: VerdictResult['gates'] = {
    evidence: evidencePass ? 'pass' : 'fail',
    feasibility: feasibilityPass ? 'pass' : 'fail',
    risk: riskPass ? 'pass' : 'fail',
    duplicate: duplicatePass ? 'pass' : 'fail',
  };

  const gate_reasons: VerdictResult['gate_reasons'] = {
    evidence: evidencePass
      ? `${input.n_sources} independent sources across ${input.n_platforms} platforms verified.`
      : `Only ${input.n_sources} source(s) on ${input.n_platforms} platform(s); requires >= ${config.gates.min_sources} sources across >= ${config.gates.min_platforms} platforms.`,
    feasibility: feasibilityPass
      ? `Estimated ${input.estimated_hours}h fits within student capacity (${availableHours}h available, ${maxFeasibleHours}h with margin).`
      : `Estimated ${input.estimated_hours}h exceeds available student capacity of ${availableHours}h (${input.estimated_hours - availableHours}h gap).`,
    risk: riskPass
      ? 'No legal, privacy, or safety blocker detected.'
      : `Blocked by risk finding: ${input.risk_blocker}`,
    duplicate: duplicatePass
      ? 'Differentiation clears duplicate-product threshold.'
      : `Matches existing product (${input.exact_clone_product}) with differentiation ${scoreMap.differentiation} < ${config.gates.duplicate_min_diff}.`,
  };

  const confidence = computeVerdictConfidence(input.scores, input.n_sources);
  const core = evaluateCoreDecision(scoreMap, baseWeights, confidence, gates, config);

  // Sensitivity check: 12 weight perturbations (+/-20% each dim) + 2 perturbations on least-confident score (+/-1) = 14 runs
  let flipped = 0;
  const details: string[] = [];

  for (const dim of ORDERED_DIMS) {
    for (const factor of [0.8, 1.2]) {
      const perturbedWeights = redistributeWeights(baseWeights, dim, factor);
      const res = evaluateCoreDecision(scoreMap, perturbedWeights, confidence, gates, config);
      if (res.verdict !== core.verdict) {
        flipped += 1;
        details.push(
          `${dim} weight ${factor < 1 ? '-20%' : '+20%'} flips verdict from ${core.verdict} to ${res.verdict} (score ${res.weightedScore}).`
        );
      }
    }
  }

  // Least confident dimension +/- 1
  const leastConfident = [...input.scores].sort((a, b) => a.confidence - b.confidence)[0];
  for (const delta of [-1, 1]) {
    const perturbedScores = {
      ...scoreMap,
      [leastConfident.dimension]: clamp(scoreMap[leastConfident.dimension] + delta, 0, 5),
    };
    const res = evaluateCoreDecision(perturbedScores, baseWeights, confidence, gates, config);
    if (res.verdict !== core.verdict) {
      flipped += 1;
      details.push(
        `${leastConfident.dimension} score ${delta > 0 ? '+1.0' : '-1.0'} flips verdict from ${core.verdict} to ${res.verdict} (score ${res.weightedScore}).`
      );
    }
  }

  const stability: StabilityType = flipped > 0 ? 'BORDERLINE' : 'STABLE';

  // What would make this GO (counterfactual solver)
  const what_would_make_go: WhatIfSuggestion[] = [];

  if (gates.feasibility === 'fail') {
    what_would_make_go.push({
      change: `Reduce scope by ${input.estimated_hours - availableHours}h to fit ${availableHours}h student capacity`,
      dimension: 'hours',
      delta: -(input.estimated_hours - availableHours),
      new_score: core.weightedScore,
      new_verdict: core.weightedScore >= config.thresholds.T_go ? 'GO' : 'PIVOT',
      new_stability: 'BORDERLINE',
    });
  }

  if (
    gates.evidence === 'pass' &&
    gates.risk === 'pass' &&
    (core.verdict !== 'GO' || stability === 'BORDERLINE')
  ) {
    // Try single-dimension improvements in 0.5 increments to find minimal change yielding STABLE GO
    const candidates: WhatIfSuggestion[] = [];
    for (const dim of FIRST_FIVE_DIMS) {
      let bestForDim: WhatIfSuggestion | null = null;
      for (const delta of [0.5, 1.0, 1.5, 2.0]) {
        const candidateScore = clamp(scoreMap[dim] + delta, 0, 5);
        if (candidateScore === scoreMap[dim]) continue;
        const nextScores = { ...scoreMap, [dim]: candidateScore };
        const nextGates = { ...gates };
        if (dim === 'differentiation' && input.exact_clone_product && candidateScore >= config.gates.duplicate_min_diff) {
          nextGates.duplicate = 'pass';
        }
        const evalRes = evaluateCoreDecision(nextScores, baseWeights, confidence, nextGates, config);
        if (evalRes.verdict === 'GO') {
          let candFlips = 0;
          for (const d of ORDERED_DIMS) {
            for (const f of [0.8, 1.2]) {
              const pw = redistributeWeights(baseWeights, d, f);
              if (evaluateCoreDecision(nextScores, pw, confidence, nextGates, config).verdict !== 'GO') {
                candFlips += 1;
              }
            }
          }
          for (const sd of [-1, 1]) {
            const pScores = {
              ...nextScores,
              [leastConfident.dimension]: clamp(nextScores[leastConfident.dimension] + sd, 0, 5),
            };
            if (evaluateCoreDecision(pScores, baseWeights, confidence, nextGates, config).verdict !== 'GO') {
              candFlips += 1;
            }
          }
          const candStability: StabilityType = candFlips > 0 ? 'BORDERLINE' : 'STABLE';
          const labelMap: Record<DimensionName, string> = {
            demand_pain: `Validate stronger user pain in ${dim} (${scoreMap[dim]} -> ${candidateScore})`,
            competition: `Narrow to less crowded niche segment (${scoreMap[dim]} -> ${candidateScore})`,
            differentiation: `Add unique differentiator beyond incumbents (${scoreMap[dim]} -> ${candidateScore})`,
            feasibility: `Trim MVP scope to raise feasibility (${scoreMap[dim]} -> ${candidateScore})`,
            risk: `Mitigate compliance/platform dependency risk (${scoreMap[dim]} -> ${candidateScore})`,
            learning: `Deepen technical architecture for learning (${scoreMap[dim]} -> ${candidateScore})`,
          };
          const suggestion: WhatIfSuggestion = {
            change: labelMap[dim],
            dimension: dim,
            delta: round1(candidateScore - scoreMap[dim]),
            new_score: evalRes.weightedScore,
            new_verdict: evalRes.verdict,
            new_stability: candStability,
          };
          if (!bestForDim || candStability === 'STABLE') {
            bestForDim = suggestion;
          }
          if (candStability === 'STABLE') {
            break;
          }
        }
      }
      if (bestForDim) {
        candidates.push(bestForDim);
      }
    }
    candidates.sort((a, b) => {
      if (a.new_stability !== b.new_stability) return a.new_stability === 'STABLE' ? -1 : 1;
      return a.delta - b.delta;
    });
    what_would_make_go.push(...candidates.slice(0, 3));
  }

  return {
    idea_id: input.idea_id,
    version: input.version,
    run_id: input.run_id,
    verdict: core.verdict,
    stability,
    score: core.weightedScore,
    confidence,
    gates,
    gate_reasons,
    weights: baseWeights,
    thresholds: {
      T_go: config.thresholds.T_go,
      T_no: config.thresholds.T_no,
      floor: config.thresholds.floor,
    },
    scores: ORDERED_DIMS.map((d) => scoreByDim[d]),
    weakest_dimension: core.weakest,
    what_would_make_go,
    sensitivity: {
      runs: 14,
      flipped,
      details,
    },
    versions: config.versions,
  };
}

export function applyChallengePenalty(
  scores: DimensionScore[],
  dimension: DimensionName,
  accepted: boolean,
  existingPenaltyCount = 0
): DimensionScore[] {
  if (!accepted) return scores;
  return scores.map((item) => {
    if (item.dimension !== dimension) return item;
    // Project.md §5.3: Each accepted objection lowers matching score by 0.5 (at most 1.0 total) and confidence by 0.1
    const penalty = existingPenaltyCount >= 2 ? 0 : 0.5;
    const nextScore = round1(clamp(item.score - penalty, 0, 5));
    const nextConf = round2(clamp(item.confidence - 0.1, 0.1, 1));
    return {
      ...item,
      score: nextScore,
      confidence: nextConf,
      reason: `${item.reason} [Critic verified objection: -${penalty} score, -0.1 confidence]`,
    };
  });
}
