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

export interface AuthUser {
  id: string;
  email: string;
  name: string;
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
  profile_hash?: string;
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

export interface StoredIdeaData {
  title: string;
  summary: string;
  problem: string;
  customer: string;
  nicheTags: string[];
  estimatedHours: number;
  riskNotes?: string;
  n_sources: number;
  n_platforms: number;
  risk_blocker: string | null;
  exact_clone_product: string | null;
  evidenceItems: EvidenceItem[];
}

export interface IdeaListItem {
  idea_id: string;
  title: string;
  source: string;
  created_at: string;
  latest_version: number;
  verdict: VerdictResult;
  idea_data: StoredIdeaData;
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

export interface RunStatusResponse {
  runId: string;
  workflow: 'discover' | 'validate';
  status: 'queued' | 'running' | 'awaiting_question' | 'awaiting_approval' | 'completed' | 'declined' | 'failed';
  spentUsd: number;
  budgetLimitUsd: number;
  steps: TraceRecord[];
  pendingQuestion: { prompt: string; field: string; reason: string } | null;
  pendingApproval: { action: string; estimatedCostUsd: number; budgetLimitUsd: number; reason: string } | null;
  discoverResult: {
    nicheWish: string;
    survivors: Array<{
      ideaId: string;
      title: string;
      summary: string;
      verdict: VerdictResult;
      debateLog: Array<{ round: number; agent: string; message: string; citations: string[] }>;
    }>;
    droppedIdeas: Array<{
      title: string;
      dropReason?: string;
      debateLog: Array<{ round: number; agent: string; message: string; citations: string[] }>;
    }>;
  } | null;
  validateResult: {
    ideaId: string;
    version: number;
    verdict: VerdictResult;
    evidenceItems: EvidenceItem[];
  } | null;
  error: string | null;
}

export interface NicheOverview {
  id: string;
  name: string;
  size: number;
  trend_slope: number;
  trend_label: 'rising' | 'flat' | 'saturated';
  gaps: Array<{ card_id: string; evidence_id: string; gap: string }>;
  series: Array<{ month: string; launches: number; mentions: number }>;
}
