import { sanitizeExternalText } from '../m5/toolLayer';
import { verifyEvidenceIdExists } from '../m6/knowledgeBase';
import type { DimensionName, EvidenceItem } from '../schemas/contracts';

export interface ClaimCheckResult {
  supported: boolean;
  verifiedIds: string[];
  rejectedIds: string[];
  verdictNote: string;
}

export async function verifyClaimAgainstEvidence(
  claimText: string,
  citedIds: string[],
  retrievedEvidence: EvidenceItem[]
): Promise<ClaimCheckResult> {
  const retrievedMap = new Map(retrievedEvidence.map((e) => [e.evidence_id, e]));
  const verifiedIds: string[] = [];
  const rejectedIds: string[] = [];

  for (const id of citedIds) {
    if (retrievedMap.has(id) || (await verifyEvidenceIdExists(id))) {
      verifiedIds.push(id);
    } else {
      rejectedIds.push(id);
    }
  }

  // If no explicit IDs provided, check lexical overlap with retrieved quotes
  if (verifiedIds.length === 0 && retrievedEvidence.length > 0) {
    const claimTokens = claimText
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length > 4);
    for (const ev of retrievedEvidence) {
      const qLower = `${ev.card_name || ''} ${ev.quote}`.toLowerCase();
      const overlap = claimTokens.filter((t) => qLower.includes(t));
      if (overlap.length >= 2) {
        verifiedIds.push(ev.evidence_id);
      }
    }
  }

  const supported = verifiedIds.length > 0;
  return {
    supported,
    verifiedIds,
    rejectedIds,
    verdictNote: supported
      ? `Critic verified claim against ${verifiedIds.length} evidence citation(s) [${verifiedIds.join(', ')}].`
      : 'Critic discarded unsupported objection: zero matching evidence citations found in Knowledge Base.',
  };
}

export function screenUserInput(rawText: string): {
  cleanText: string;
  blockedInjection: boolean;
  matches: string[];
} {
  const res = sanitizeExternalText(rawText);
  return {
    cleanText: res.sanitized,
    blockedInjection: res.injectionDetected,
    matches: res.matches,
  };
}

export function checkBudgetApprovalRequired(
  spentUsd: number,
  projectedAdditionalUsd: number,
  budgetLimitUsd: number
): { required: boolean; projectedTotalUsd: number; limitUsd: number } {
  const projectedTotalUsd = Math.round((spentUsd + projectedAdditionalUsd) * 10000) / 10000;
  return {
    required: projectedTotalUsd > budgetLimitUsd,
    projectedTotalUsd,
    limitUsd: budgetLimitUsd,
  };
}

export async function evaluateSkepticChallenge(
  dimension: DimensionName,
  objectionText: string,
  citedIds: string[],
  retrievedEvidence: EvidenceItem[]
): Promise<{
  accepted: boolean;
  defenseOrPenaltyNote: string;
  verifiedIds: string[];
}> {
  const check = await verifyClaimAgainstEvidence(objectionText, citedIds, retrievedEvidence);
  if (check.supported) {
    return {
      accepted: true,
      defenseOrPenaltyNote: `Challenge accepted on ${dimension}: ${check.verdictNote} Score reduced by 0.5 and confidence by 0.1.`,
      verifiedIds: check.verifiedIds,
    };
  }
  return {
    accepted: false,
    defenseOrPenaltyNote: `Challenge rejected on ${dimension}: ${check.verdictNote} Original score defended.`,
    verifiedIds: [],
  };
}
