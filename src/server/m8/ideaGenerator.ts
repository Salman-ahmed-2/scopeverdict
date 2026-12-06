import { searchKnowledgeBase } from '../m6/knowledgeBase';
import { analyzeNiches } from '../m7/nicheAnalyst';
import { verifyClaimAgainstEvidence } from '../m12/criticGuardrails';
import type { EvidenceItem, StudentProfile } from '../schemas/contracts';

export interface ProposedIdeaDraft {
  title: string;
  summary: string;
  problem: string;
  customer: string;
  nicheTags: string[];
  estimatedHours: number;
  riskNotes: string;
  gapEvidenceIds: string[];
  debateLog: Array<{
    round: number;
    agent: 'ideator' | 'gap_analyst' | 'skeptic' | 'critic';
    message: string;
    citations: string[];
  }>;
  dropped: boolean;
  dropReason?: string;
}

export async function runIdeationDebate(
  profile: StudentProfile,
  nicheWish: string
): Promise<{
  survivors: ProposedIdeaDraft[];
  droppedIdeas: ProposedIdeaDraft[];
  evidencePool: EvidenceItem[];
}> {
  const cleanWish = nicheWish.trim() || profile.interests[0] || 'devtools';
  const niches = await analyzeNiches(cleanWish === 'all' ? undefined : cleanWish);
  const targetNiche = niches[0]?.name || profile.interests[0] || 'devtools';

  const searchRes = await searchKnowledgeBase({
    query: `${cleanWish} ${profile.skills.slice(0, 3).join(' ')}`,
    niche: niches[0]?.name,
    limit: 10,
  });

  const evidencePool =
    searchRes.items.length >= 3
      ? searchRes.items
      : (await searchKnowledgeBase({ query: targetNiche, limit: 10 })).items;

  const availableHours =
    profile.hours_per_week * profile.weeks_available * profile.team_size;

  const c0 = evidencePool[0];
  const c1 = evidencePool[1] || evidencePool[0];
  const c2 = evidencePool[2] || evidencePool[0];
  const c3 = evidencePool[3] || evidencePool[1] || evidencePool[0];

  const candidates: ProposedIdeaDraft[] = [
    {
      title: `${targetNiche.toUpperCase()} Regression & Policy Guard`,
      summary: `Lightweight ${profile.skills[0] || 'TypeScript'} tool that catches configuration regressions in CI pull requests before merge.`,
      problem: c0?.quote || `Teams repeatedly hit silent configuration drift in ${targetNiche} workflows.`,
      customer: `${targetNiche} engineers and student teams`,
      nicheTags: [targetNiche],
      estimatedHours: Math.max(40, Math.round(availableHours * 0.72)),
      riskNotes: 'Uses public GitHub/CI APIs only; zero private data storage.',
      gapEvidenceIds: [c0?.evidence_id, c1?.evidence_id].filter(Boolean) as string[],
      debateLog: [],
      dropped: false,
    },
    {
      title: `Cited Evidence Workbench for ${targetNiche}`,
      summary: `Local-first retrieval workspace linking every technical claim to immutable ${targetNiche} source chunks.`,
      problem: c1?.quote || `Builders waste hours manually cross-checking scattered ${targetNiche} threads.`,
      customer: 'Technical founders, researchers, and CS students',
      nicheTags: [targetNiche, 'ai-infra'],
      estimatedHours: Math.max(50, Math.round(availableHours * 0.85)),
      riskNotes: 'Public metadata indexing with rate limits and injection filtering.',
      gapEvidenceIds: [c1?.evidence_id, c2?.evidence_id].filter(Boolean) as string[],
      debateLog: [],
      dropped: false,
    },
    {
      title: `Zero-Config Sandbox Evaluator (${targetNiche})`,
      summary: `Automated benchmark runner measuring cost, latency, and accuracy across ${targetNiche} alternatives.`,
      problem: c2?.quote || `Developers lack reproducible before/after benchmarks when picking ${targetNiche} tools.`,
      customer: 'DevOps engineers and course project teams',
      nicheTags: [targetNiche, 'devtools'],
      estimatedHours: Math.max(45, Math.round(availableHours * 0.78)),
      riskNotes: 'Runs inside isolated containers without external write permissions.',
      gapEvidenceIds: [c2?.evidence_id, c3?.evidence_id].filter(Boolean) as string[],
      debateLog: [],
      dropped: false,
    },
    {
      title: `Enterprise Multi-Region ${targetNiche} Mesh & Billing Suite`,
      summary: `Full enterprise billing, multi-cloud Kubernetes control plane, and compliance wrapper for ${targetNiche}.`,
      problem: c3?.quote || `Large enterprises struggle with global multi-region governance in ${targetNiche}.`,
      customer: 'Fortune 500 platform teams',
      nicheTags: [targetNiche],
      estimatedHours: Math.round(availableHours * 2.4),
      riskNotes: 'Requires SOC2 compliance and enterprise procurement integration.',
      gapEvidenceIds: [c3?.evidence_id].filter(Boolean) as string[],
      debateLog: [],
      dropped: false,
    },
  ];

  // Bounded 3-round debate: Ideator -> Gap Analyst -> Skeptic -> Critic
  for (const idea of candidates) {
    // Round 1: Ideator + Gap Analyst
    idea.debateLog.push({
      round: 1,
      agent: 'ideator',
      message: `Proposed "${idea.title}" scoped at ${idea.estimatedHours}h for a ${profile.team_size}-person team (${availableHours}h capacity).`,
      citations: idea.gapEvidenceIds,
    });
    idea.debateLog.push({
      round: 1,
      agent: 'gap_analyst',
      message: `Attached complaint quote: "${idea.problem.slice(0, 140)}"`,
      citations: idea.gapEvidenceIds,
    });

    // Round 2: Skeptic + Critic
    const isOversized = idea.estimatedHours > availableHours * 1.1;
    const skepticMsg = isOversized
      ? `Objection: Estimated ${idea.estimatedHours}h exceeds student capacity (${availableHours}h) and overlaps entrenched incumbents.`
      : `Objection: Incumbent tools in ${targetNiche} already cover basic monitoring; needs sharp differentiation.`;
    const skepticCitations = isOversized
      ? [c3?.evidence_id || c0?.evidence_id].filter(Boolean) as string[]
      : [];

    idea.debateLog.push({
      round: 2,
      agent: 'skeptic',
      message: skepticMsg,
      citations: skepticCitations,
    });

    const criticCheck = await verifyClaimAgainstEvidence(skepticMsg, skepticCitations, evidencePool);
    idea.debateLog.push({
      round: 2,
      agent: 'critic',
      message: criticCheck.verdictNote,
      citations: criticCheck.verifiedIds,
    });

    if (isOversized && criticCheck.supported) {
      idea.dropped = true;
      idea.dropReason = `Defeated in Round 2 debate: ${idea.estimatedHours}h scope exceeds ${availableHours}h student capacity with Critic-verified objection.`;
    }
  }

  return {
    survivors: candidates.filter((c) => !c.dropped),
    droppedIdeas: candidates.filter((c) => c.dropped),
    evidencePool,
  };
}
