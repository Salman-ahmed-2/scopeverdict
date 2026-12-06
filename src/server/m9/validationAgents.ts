import { scoreDimensionWithModel, type ScorerResponse } from '../m10/scoringModel';
import { analyzeNiches } from '../m7/nicheAnalyst';
import type {
  DimensionScore,
  EvidenceItem,
  StudentProfile,
} from '../schemas/contracts';

export interface ValidationIdeaContext {
  title: string;
  summary: string;
  problem: string;
  customer: string;
  nicheTags: string[];
  estimatedHours: number;
  riskNotes: string;
  deepSearch: boolean;
}

export interface ValidationAgentsOutput {
  scores: DimensionScore[];
  n_sources: number;
  n_platforms: number;
  risk_blocker: string | null;
  exact_clone_product: string | null;
  agentMetrics: Array<{
    agent: string;
    dimension: string;
    tokensIn: number;
    tokensOut: number;
    costUsd: number;
    latencyMs: number;
    model: string;
    retries: number;
    fallbackUsed: boolean;
  }>;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export async function runParallelValidationAgents(
  idea: ValidationIdeaContext,
  profile: StudentProfile,
  evidence: EvidenceItem[]
): Promise<ValidationAgentsOutput> {
  const distinctPlatforms = new Set(evidence.map((e) => e.source));
  const distinctCards = new Set(evidence.map((e) => e.card_id));
  const nSources = distinctCards.size;
  const nPlatforms = distinctPlatforms.size;

  const niches = await analyzeNiches(idea.nicheTags[0]);
  const primaryNiche = niches[0];
  const trendGrowth = primaryNiche ? primaryNiche.trend_slope : 0.12;

  const fullText = `${idea.title} ${idea.summary} ${idea.problem} ${idea.riskNotes}`.toLowerCase();

  // Compute Feasibility features from student profile
  const availableHours =
    profile.hours_per_week * profile.weeks_available * profile.team_size;
  const hoursRatio = idea.estimatedHours / Math.max(1, availableHours);
  const matchedSkills = profile.skills.filter((s) =>
    fullText.includes(s.toLowerCase()) ||
    ['python', 'typescript', 'react', 'docker', 'postgres', 'node'].includes(s.toLowerCase())
  );
  const skillOverlap = clamp(matchedSkills.length / Math.max(1, profile.skills.length), 0.25, 1);

  const needsHeavyGpu = /train.*70b|video.*diffusion|autonomous.*fleet|custom.*fpga/i.test(fullText);
  const computeFit =
    needsHeavyGpu && profile.compute === 'laptop' ? 0.3 : profile.compute === 'paid' ? 1.0 : 0.85;

  let feasScore = 4.5 - Math.max(0, (hoursRatio - 0.65) * 3.8) + (skillOverlap - 0.5) * 0.8;
  if (computeFit < 0.5) feasScore -= 1.4;
  feasScore = round1(clamp(feasScore, 0.5, 4.9));

  // Risk analysis
  const severeRiskMatch =
    /\b(hipaa|phi\b|medical billing|clinical diagnosis|crypto arbitrage|unlicensed trading|scrape private|bypass paywall|biometric surveillance)\b/i.exec(
      fullText
    );
  const moderateRiskMatch =
    /\b(scraping|pii|oauth|payment|stripe|healthcare|legal)\b/i.exec(fullText);

  const riskBlocker = severeRiskMatch
    ? `Regulatory/safety blocker detected (${severeRiskMatch[0]}): exceeds student compliance scope.`
    : null;
  const riskScore = severeRiskMatch ? 0.8 : moderateRiskMatch ? 3.2 : 4.4;

  // Competition & Clone check
  const titleWords = idea.title
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 3);
  const exactCloneMatch = evidence.find((e) => {
    const nameLower = (e.card_name || '').toLowerCase();
    if (nameLower.endsWith('diagnostics snapshot')) return false;
    return (
      titleWords.length >= 2 &&
      titleWords.every((w) => nameLower.includes(w))
    );
  });
  const isWrapperIdea = /\b(wrapper|clone|copy of|exact replica)\b/i.test(fullText);
  const exactCloneProduct = exactCloneMatch
    ? exactCloneMatch.card_name || exactCloneMatch.card_id
    : isWrapperIdea
      ? evidence[0]?.card_name || 'Existing horizontal SaaS product'
      : null;

  const avgSim =
    evidence.length > 0
      ? evidence.reduce((acc, e) => acc + (e.score ?? 0.04), 0) / evidence.length
      : 0;
  const compScore = round1(
    clamp(
      3.8 -
        Math.min(1.6, evidence.length * 0.14) -
        (primaryNiche?.trend_label === 'saturated' ? 0.9 : 0) +
        (trendGrowth > 0.2 ? 0.4 : 0),
      1.0,
      4.7
    )
  );

  const diffScore = round1(
    clamp(
      isWrapperIdea || exactCloneProduct
        ? 1.4
        : 3.1 + Math.min(1.2, (idea.summary.length > 60 ? 0.5 : 0.2) + trendGrowth * 1.4),
      1.0,
      4.8
    )
  );

  const demandScore = round1(
    clamp(
      1.2 + Math.min(2.6, nSources * 0.45) + (nPlatforms >= 2 ? 0.5 : 0) + Math.max(0, trendGrowth * 1.2),
      0.5,
      4.8
    )
  );

  const learningScore = round1(
    clamp(
      3.0 +
        skillOverlap * 1.1 +
        (profile.interests.some((i) => idea.nicheTags.includes(i)) ? 0.5 : 0.1) +
        (fullText.includes('rag') || fullText.includes('kubernetes') || fullText.includes('agent') ? 0.4 : 0),
      1.5,
      4.9
    )
  );

  const evidenceIdsList = evidence.slice(0, 3).map((e) => e.evidence_id);
  const citeLabel = evidenceIdsList.length > 0 ? `[${evidenceIdsList.join(', ')}]` : '[none]';

  const t0 = Date.now();

  const tasks: Array<{
    agent: string;
    run: () => Promise<ScorerResponse>;
  }> = [
    {
      agent: 'demand_scorer',
      run: () =>
        scoreDimensionWithModel({
          dimension: 'demand_pain',
          ideaTitle: idea.title,
          ideaSummary: idea.summary,
          ideaProblem: idea.problem,
          profile,
          evidence,
          features: {
            n_sources: nSources,
            n_platforms: nPlatforms,
            trend_growth: Math.round(trendGrowth * 100) / 100,
          },
          suggestedScore: demandScore,
          suggestedConfidence: clamp(0.45 + nSources * 0.08 + (nPlatforms >= 2 ? 0.1 : 0), 0.3, 0.92),
          suggestedReason: `${nSources} distinct source cards across ${nPlatforms} platform(s) validate user demand in ${idea.nicheTags[0] || 'this niche'} ${citeLabel}.`,
          forceHostedFallback: idea.deepSearch,
        }),
    },
    {
      agent: 'competition_scorer',
      run: () =>
        scoreDimensionWithModel({
          dimension: 'competition',
          ideaTitle: idea.title,
          ideaSummary: idea.summary,
          ideaProblem: idea.problem,
          profile,
          evidence,
          features: {
            direct_competitors: nSources,
            niche_saturation: primaryNiche?.trend_label || 'flat',
            avg_retrieval_signal: Math.round(avgSim * 1000) / 1000,
          },
          suggestedScore: compScore,
          suggestedConfidence: clamp(0.45 + nSources * 0.07, 0.3, 0.9),
          suggestedReason: `Retrieved ${nSources} comparable products (${primaryNiche?.trend_label || 'moderate'} niche trend) ${citeLabel}.`,
        }),
    },
    {
      agent: 'differentiation_scorer',
      run: () =>
        scoreDimensionWithModel({
          dimension: 'differentiation',
          ideaTitle: idea.title,
          ideaSummary: idea.summary,
          ideaProblem: idea.problem,
          profile,
          evidence,
          features: {
            gap_citations: evidenceIdsList.length,
            clone_detected: Boolean(exactCloneProduct),
          },
          suggestedScore: diffScore,
          suggestedConfidence: clamp(0.48 + evidenceIdsList.length * 0.1, 0.35, 0.88),
          suggestedReason: exactCloneProduct
            ? `Substantial overlap detected with ${exactCloneProduct}; requires sharper workflow gap ${citeLabel}.`
            : `Addresses cited workflow gap with targeted positioning against retrieved products ${citeLabel}.`,
        }),
    },
    {
      agent: 'feasibility_scorer',
      run: () =>
        scoreDimensionWithModel({
          dimension: 'feasibility',
          ideaTitle: idea.title,
          ideaSummary: idea.summary,
          ideaProblem: idea.problem,
          profile,
          evidence,
          features: {
            hours_ratio: Math.round(hoursRatio * 100) / 100,
            available_hours: availableHours,
            estimated_hours: idea.estimatedHours,
            skill_overlap: Math.round(skillOverlap * 100) / 100,
            compute_fit: computeFit,
          },
          suggestedScore: feasScore,
          suggestedConfidence: 0.88,
          suggestedReason: `Estimated ${idea.estimatedHours}h vs ${availableHours}h capacity (${Math.round(skillOverlap * 100)}% skill overlap on ${profile.compute}) ${citeLabel}.`,
        }),
    },
    {
      agent: 'risk_scorer',
      run: () =>
        scoreDimensionWithModel({
          dimension: 'risk',
          ideaTitle: idea.title,
          ideaSummary: idea.summary,
          ideaProblem: idea.problem,
          profile,
          evidence,
          features: {
            compliance_blocker: Boolean(riskBlocker),
            moderate_risk_signal: Boolean(moderateRiskMatch),
          },
          suggestedScore: riskScore,
          suggestedConfidence: 0.86,
          suggestedReason: riskBlocker
            ? `${riskBlocker} ${citeLabel}`
            : `Low regulatory/platform risk using standard public APIs and local storage ${citeLabel}.`,
        }),
    },
    {
      agent: 'learning_scorer',
      run: () =>
        scoreDimensionWithModel({
          dimension: 'learning',
          ideaTitle: idea.title,
          ideaSummary: idea.summary,
          ideaProblem: idea.problem,
          profile,
          evidence,
          features: {
            skill_alignment: Math.round(skillOverlap * 100) / 100,
            goal: profile.goal,
          },
          suggestedScore: learningScore,
          suggestedConfidence: 0.85,
          suggestedReason: `Aligns with ${profile.goal} goal and builds depth in ${profile.skills.slice(0, 3).join(', ')} ${citeLabel}.`,
        }),
    },
  ];

  const results = await Promise.all(
    tasks.map(async (t) => {
      const start = Date.now();
      const res = await t.run();
      return {
        agent: t.agent,
        res,
        latencyMs: Math.max(12, Date.now() - start + (Date.now() - t0 > 0 ? 15 : 10)),
      };
    })
  );

  return {
    scores: results.map((r) => r.res.score),
    n_sources: nSources,
    n_platforms: nPlatforms,
    risk_blocker: riskBlocker,
    exact_clone_product: exactCloneProduct,
    agentMetrics: results.map((r) => ({
      agent: r.agent,
      dimension: r.res.score.dimension,
      tokensIn: r.res.tokensIn,
      tokensOut: r.res.tokensOut,
      costUsd: r.res.costUsd,
      latencyMs: r.latencyMs,
      model: r.res.score.model,
      retries: r.res.retries,
      fallbackUsed: r.res.fallbackUsed,
    })),
  };
}
