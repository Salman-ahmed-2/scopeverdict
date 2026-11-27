export type DimensionName =
  | 'demand_pain'
  | 'competition'
  | 'differentiation'
  | 'feasibility'
  | 'risk'
  | 'learning';

export type GoalType = 'startup' | 'portfolio' | 'course_project';
export type ComputeType = 'laptop' | 'free_gpu' | 'paid';
export type VerdictType = 'GO' | 'PIVOT' | 'NO-GO' | 'INSUFFICIENT_EVIDENCE';
export type StabilityType = 'STABLE' | 'BORDERLINE';
export type GateStatus = 'pass' | 'fail';

export interface IdeaCard {
  id: string;
  name: string;
  summary: string;
  problem: string;
  customer: string;
  niche_tags: string[];
  stage: string;
  funding_usd: number;
  source: string;
  url: string;
  published_at: string;
  fetched_at: string;
  text: string;
}

export interface StudentProfile {
  user_id: string;
  skills: string[];
  hours_per_week: number;
  weeks_available: number;
  team_size: number;
  compute: ComputeType;
  goal: GoalType;
  interests: string[];
}

export interface EvidenceItem {
  evidence_id: string;
  card_id: string;
  card_name?: string;
  quote: string;
  source: string;
  url: string;
  niche?: string;
  retrieved_at: string;
  score?: number;
}

export interface DimensionScore {
  dimension: DimensionName;
  score: number;
  confidence: number;
  evidence_ids: string[];
  features: Record<string, number | string | boolean>;
  reason: string;
  rubric_version: string;
  model: string;
}

export interface WhatIfSuggestion {
  change: string;
  dimension: DimensionName | 'hours';
  delta: number;
  new_score: number;
  new_verdict: VerdictType;
  new_stability: StabilityType;
}

export interface VerdictResult {
  idea_id: string;
  version: number;
  run_id: string;
  verdict: VerdictType;
  stability: StabilityType;
  score: number;
  confidence: number;
  gates: {
    evidence: GateStatus;
    feasibility: GateStatus;
    risk: GateStatus;
    duplicate: GateStatus;
  };
  gate_reasons: Record<'evidence' | 'feasibility' | 'risk' | 'duplicate', string>;
  weights: Record<DimensionName, number>;
  thresholds: {
    T_go: number;
    T_no: number;
    floor: number;
  };
  scores: DimensionScore[];
  weakest_dimension: DimensionName;
  what_would_make_go: WhatIfSuggestion[];
  sensitivity: {
    runs: number;
    flipped: number;
    details: string[];
  };
  versions: {
    engine: string;
    rubrics: string;
    profile_weights: string;
  };
}

export interface TraceRecord {
  run_id: string;
  step_id: number;
  parent_step: number | null;
  agent: string;
  kind: 'tool_call' | 'llm_call' | 'decision';
  tool: string;
  input: string;
  output: string;
  tokens_in: number;
  tokens_out: number;
  cost_usd: number;
  latency_ms: number;
  retries: number;
  model: string;
  cache_hit: boolean;
  error: string | null;
  ts: string;
}

export function validateStudentProfile(input: unknown): { ok: true; value: Omit<StudentProfile, 'user_id'> } | { ok: false; error: string } {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'Profile payload must be an object.' };
  }
  const obj = input as Record<string, unknown>;
  const skills = Array.isArray(obj.skills)
    ? obj.skills.map((s) => String(s).trim().toLowerCase()).filter(Boolean)
    : [];
  const interests = Array.isArray(obj.interests)
    ? obj.interests.map((s) => String(s).trim().toLowerCase()).filter(Boolean)
    : [];
  const hours = Number(obj.hours_per_week);
  const weeks = Number(obj.weeks_available);
  const teamSize = Number(obj.team_size);
  const compute = String(obj.compute || 'laptop') as ComputeType;
  const goal = String(obj.goal || 'portfolio') as GoalType;

  if (!Number.isFinite(hours) || hours < 1 || hours > 80) {
    return { ok: false, error: 'hours_per_week must be between 1 and 80.' };
  }
  if (!Number.isFinite(weeks) || weeks < 1 || weeks > 104) {
    return { ok: false, error: 'weeks_available must be between 1 and 104.' };
  }
  if (!Number.isFinite(teamSize) || teamSize < 1 || teamSize > 12) {
    return { ok: false, error: 'team_size must be between 1 and 12.' };
  }
  if (!['laptop', 'free_gpu', 'paid'].includes(compute)) {
    return { ok: false, error: 'compute must be laptop, free_gpu, or paid.' };
  }
  if (!['startup', 'portfolio', 'course_project'].includes(goal)) {
    return { ok: false, error: 'goal must be startup, portfolio, or course_project.' };
  }
  if (skills.length === 0) {
    return { ok: false, error: 'Provide at least one technical skill.' };
  }

  return {
    ok: true,
    value: {
      skills,
      hours_per_week: Math.round(hours),
      weeks_available: Math.round(weeks),
      team_size: Math.round(teamSize),
      compute,
      goal,
      interests: interests.length > 0 ? interests : ['devtools'],
    },
  };
}

export function validateDimensionScore(input: unknown): { ok: true; value: DimensionScore } | { ok: false; error: string } {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'Dimension score must be an object.' };
  }
  const obj = input as Record<string, unknown>;
  const validDims: DimensionName[] = [
    'demand_pain',
    'competition',
    'differentiation',
    'feasibility',
    'risk',
    'learning',
  ];
  if (!validDims.includes(obj.dimension as DimensionName)) {
    return { ok: false, error: `Invalid dimension: ${String(obj.dimension)}` };
  }
  const score = Number(obj.score);
  const confidence = Number(obj.confidence);
  if (!Number.isFinite(score) || score < 0 || score > 5) {
    return { ok: false, error: 'score must be between 0 and 5.' };
  }
  if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
    return { ok: false, error: 'confidence must be between 0 and 1.' };
  }
  if (!Array.isArray(obj.evidence_ids)) {
    return { ok: false, error: 'evidence_ids must be an array.' };
  }
  if (typeof obj.reason !== 'string' || obj.reason.trim().length < 5) {
    return { ok: false, error: 'reason must be a non-empty explanation.' };
  }
  return {
    ok: true,
    value: {
      dimension: obj.dimension as DimensionName,
      score: Math.round(score * 10) / 10,
      confidence: Math.round(confidence * 100) / 100,
      evidence_ids: obj.evidence_ids.map((id) => String(id)),
      features: (obj.features && typeof obj.features === 'object' ? obj.features : {}) as Record<string, number | string | boolean>,
      reason: obj.reason.trim(),
      rubric_version: String(obj.rubric_version || `${String(obj.dimension)}@v3`),
      model: String(obj.model || 'scorer-lora@v2'),
    },
  };
}

export function validateIdeaInput(input: unknown): {
  ok: true;
  value: {
    title: string;
    summary: string;
    problem: string;
    customer: string;
    nicheTags: string[];
    estimatedHours: number;
    deepSearch: boolean;
    riskNotes: string;
  };
} | { ok: false; error: string } {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'Idea submission must be a JSON object.' };
  }
  const obj = input as Record<string, unknown>;
  const title = String(obj.title || '').trim();
  const summary = String(obj.summary || '').trim();
  const problem = String(obj.problem || '').trim();
  const customer = String(obj.customer || '').trim();
  const riskNotes = String(obj.riskNotes || '').trim();
  const estimatedHours = obj.estimatedHours !== undefined ? Number(obj.estimatedHours) : 120;
  const deepSearch = Boolean(obj.deepSearch);
  const nicheTags = Array.isArray(obj.nicheTags)
    ? obj.nicheTags.map((t) => String(t).trim().toLowerCase()).filter(Boolean)
    : ['devtools'];

  if (title.length < 3 || title.length > 120) {
    return { ok: false, error: 'Idea title must be between 3 and 120 characters.' };
  }
  if (summary.length < 10) {
    return { ok: false, error: 'Idea summary must be at least 10 characters.' };
  }
  if (problem.length < 10) {
    return { ok: false, error: 'Problem description must be at least 10 characters.' };
  }
  if (!Number.isFinite(estimatedHours) || estimatedHours < 5 || estimatedHours > 2000) {
    return { ok: false, error: 'estimatedHours must be between 5 and 2000.' };
  }
  return {
    ok: true,
    value: {
      title,
      summary,
      problem,
      customer: customer || 'Software engineers and students',
      nicheTags: nicheTags.length > 0 ? nicheTags : ['devtools'],
      estimatedHours: Math.round(estimatedHours),
      deepSearch,
      riskNotes,
    },
  };
}
