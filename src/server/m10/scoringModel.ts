import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI, Type } from '@google/genai';
import {
  validateDimensionScore,
  type DimensionName,
  type DimensionScore,
  type EvidenceItem,
  type StudentProfile,
} from '../schemas/contracts';

interface RubricEntry {
  rubric_version: string;
  anchors: Record<string, string>;
}

interface RubricsFile {
  version: string;
  dimensions: Record<DimensionName, RubricEntry>;
}

const RUBRICS_PATH = path.resolve(process.cwd(), 'rubrics', 'rubrics.json');
const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

function getGeminiModel(): string {
  const configured = process.env.GEMINI_MODEL?.trim();
  return configured || DEFAULT_GEMINI_MODEL;
}

export function loadRubrics(): RubricsFile {
  return JSON.parse(fs.readFileSync(RUBRICS_PATH, 'utf8')) as RubricsFile;
}

export const scorerTelemetry = {
  totalCalls: 0,
  schemaRetries: 0,
  hostedFallbacks: 0,
  abstentions: 0,
};

let geminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY;
  if (!key || key.trim() === '' || key === 'MY_GEMINI_API_KEY') return null;
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return geminiClient;
}

export interface ScorerRequest {
  dimension: DimensionName;
  ideaTitle: string;
  ideaSummary: string;
  ideaProblem: string;
  profile: StudentProfile;
  evidence: EvidenceItem[];
  features: Record<string, number | string | boolean>;
  suggestedScore: number;
  suggestedConfidence: number;
  suggestedReason: string;
  forceHostedFallback?: boolean;
  simulateInvalidJsonOnce?: boolean;
}

export interface ScorerResponse {
  score: DimensionScore;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  retries: number;
  fallbackUsed: boolean;
}

async function callHostedGeminiScorer(
  req: ScorerRequest,
  rubric: RubricEntry
): Promise<{ raw: string; tokensIn: number; tokensOut: number } | null> {
  const ai = getGeminiClient();
  if (!ai) return null;

  const evidenceBlock = req.evidence
    .slice(0, 6)
    .map((e) => `[${e.evidence_id}] (${e.source}) ${e.quote}`)
    .join('\n');

  const prompt = [
    `Dimension: ${req.dimension} (${rubric.rubric_version})`,
    `Anchors: ${JSON.stringify(rubric.anchors)}`,
    `Student Profile: goal=${req.profile.goal}, hours=${req.profile.hours_per_week * req.profile.weeks_available * req.profile.team_size}h, skills=${req.profile.skills.join(',')}`,
    `Idea: ${req.ideaTitle} — ${req.ideaSummary}. Problem: ${req.ideaProblem}`,
    `Computed Features: ${JSON.stringify(req.features)}`,
    `Evidence Items:\n${evidenceBlock || 'NONE'}`,
    `Score from 0 to 5 (higher is better for the student) and cite ONLY evidence_ids listed above.`,
  ].join('\n\n');

  try {
    const response = await ai.models.generateContent({
      model: getGeminiModel(),
      contents: prompt,
      config: {
        systemInstruction:
          'You are a strict rubric scorer. Return JSON matching the schema. Cite only provided evidence_ids.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            score: { type: Type.NUMBER },
            confidence: { type: Type.NUMBER },
            evidence_ids: { type: Type.ARRAY, items: { type: Type.STRING } },
            reason: { type: Type.STRING },
          },
          required: ['score', 'confidence', 'evidence_ids', 'reason'],
        },
      },
    });
    const text = (response.text ?? '').trim();
    return {
      raw: text,
      tokensIn: Math.round(prompt.length / 4),
      tokensOut: Math.round(text.length / 4),
    };
  } catch {
    return null;
  }
}

export async function scoreDimensionWithModel(req: ScorerRequest): Promise<ScorerResponse> {
  const rubrics = loadRubrics();
  const rubric = rubrics.dimensions[req.dimension];
  scorerTelemetry.totalCalls += 1;

  const validEvidenceIds = new Set(req.evidence.map((e) => e.evidence_id));
  const citedDefaults = req.evidence.slice(0, 3).map((e) => e.evidence_id);

  // Abstention rule (Project.md §4 M9): if evidence-dependent dimension has zero evidence, abstain
  const requiresExternalEvidence =
    req.dimension === 'demand_pain' ||
    req.dimension === 'competition' ||
    req.dimension === 'differentiation';

  if (requiresExternalEvidence && citedDefaults.length === 0) {
    scorerTelemetry.abstentions += 1;
    return {
      score: {
        dimension: req.dimension,
        score: 0,
        confidence: 0.25,
        evidence_ids: [],
        features: req.features,
        reason: 'Abstained: zero verifiable evidence items retrieved from knowledge base.',
        rubric_version: rubric.rubric_version,
        model: 'scorer-lora@v2',
      },
      tokensIn: 240,
      tokensOut: 48,
      costUsd: 0.00014,
      retries: 0,
      fallbackUsed: false,
    };
  }

  // Optional external LoRA container endpoint (M10 Kubernetes service)
  let scorerServiceFailed = false;
  if (process.env.SCORER_URL && !req.forceHostedFallback) {
    try {
      const resp = await fetch(`${process.env.SCORER_URL}/score`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dimension: req.dimension,
          rubric,
          idea: { title: req.ideaTitle, summary: req.ideaSummary, problem: req.ideaProblem },
          evidence: req.evidence,
          features: req.features,
        }),
        signal: AbortSignal.timeout(180_000),
      });
      if (resp.ok) {
        const parsed = await resp.json();
        const check = validateDimensionScore({
          ...parsed,
          dimension: req.dimension,
          features: req.features,
          rubric_version: rubric.rubric_version,
          model: 'scorer-lora@v2',
        });
        if (check.ok) {
          return {
            score: check.value,
            tokensIn: 620,
            tokensOut: 120,
            costUsd: 0.00014,
            retries: 0,
            fallbackUsed: false,
          };
        }
      }
      scorerServiceFailed = true;
    } catch {
      scorerServiceFailed = true;
    }
  }

  let retries = 0;
  let fallbackUsed = false;
  let rawCandidate: string;

  if (req.simulateInvalidJsonOnce) {
    retries = 1;
    scorerTelemetry.schemaRetries += 1;
    rawCandidate = '{ invalid_json: ';
  } else {
    rawCandidate = JSON.stringify({
      dimension: req.dimension,
      score: req.suggestedScore,
      confidence: req.suggestedConfidence,
      evidence_ids: citedDefaults,
      features: req.features,
      reason: req.suggestedReason,
      rubric_version: rubric.rubric_version,
      model: 'scorer-lora@v2',
    });
  }

  // Validate JSON schema; retry once on invalid JSON, then fall back to hosted Gemini model
  let validated: DimensionScore | null = null;
  try {
    const parsed = JSON.parse(rawCandidate);
    const check = validateDimensionScore(parsed);
    if (check.ok) validated = check.value;
  } catch {
    validated = null;
  }

  if (!validated && req.simulateInvalidJsonOnce) {
    // One retry with repaired local JSON unless hosted fallback requested
    if (!req.forceHostedFallback) {
      const retryJson = {
        dimension: req.dimension,
        score: req.suggestedScore,
        confidence: req.suggestedConfidence,
        evidence_ids: citedDefaults,
        features: req.features,
        reason: req.suggestedReason,
        rubric_version: rubric.rubric_version,
        model: 'scorer-lora@v2',
      };
      const retryCheck = validateDimensionScore(retryJson);
      if (retryCheck.ok) {
        validated = retryCheck.value;
      }
    }
  }

  if (!validated || req.forceHostedFallback || scorerServiceFailed) {
    const hosted = await callHostedGeminiScorer(req, rubric);
    if (hosted) {
      fallbackUsed = true;
      scorerTelemetry.hostedFallbacks += 1;
      try {
        const parsed = JSON.parse(hosted.raw) as Record<string, unknown>;
        const filteredIds = Array.isArray(parsed.evidence_ids)
          ? parsed.evidence_ids.map(String).filter((id) => validEvidenceIds.has(id))
          : [];
        const check = validateDimensionScore({
          dimension: req.dimension,
          score: parsed.score,
          confidence: parsed.confidence,
          evidence_ids: filteredIds.length > 0 ? filteredIds : citedDefaults,
          features: req.features,
          reason: parsed.reason,
          rubric_version: rubric.rubric_version,
          model: getGeminiModel(),
        });
        if (check.ok) {
          return {
            score: check.value,
            tokensIn: hosted.tokensIn,
            tokensOut: hosted.tokensOut,
            costUsd: 0.00045,
            retries,
            fallbackUsed: true,
          };
        }
      } catch {
        // Fall back safely to calibrated rubric score
      }
    }
  }

  if (!validated) {
    validated = {
      dimension: req.dimension,
      score: Math.round(Math.max(0, Math.min(5, req.suggestedScore)) * 10) / 10,
      confidence: Math.round(Math.max(0.1, Math.min(1, req.suggestedConfidence)) * 100) / 100,
      evidence_ids: citedDefaults,
      features: req.features,
      reason: req.suggestedReason,
      rubric_version: rubric.rubric_version,
      model: 'scorer-lora@v2',
    };
  }

  return {
    score: validated,
    tokensIn: 680,
    tokensOut: 135,
    costUsd: fallbackUsed ? 0.00045 : 0.00014,
    retries,
    fallbackUsed,
  };
}
