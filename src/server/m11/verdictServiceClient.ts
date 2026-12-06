import { computeVerdict as computeVerdictLocally } from './verdictEngine';
import type { VerdictInput } from './verdictEngine';
import type { VerdictResult } from '../schemas/contracts';

function isVerdictResult(value: unknown): value is VerdictResult {
  if (!value || typeof value !== 'object') return false;
  const result = value as Partial<VerdictResult>;
  return (
    typeof result.idea_id === 'string' &&
    typeof result.version === 'number' &&
    typeof result.run_id === 'string' &&
    ['GO', 'PIVOT', 'NO-GO', 'INSUFFICIENT_EVIDENCE'].includes(String(result.verdict)) &&
    typeof result.score === 'number' &&
    Array.isArray(result.scores)
  );
}

export async function computeVerdictWithConfiguredService(
  input: VerdictInput
): Promise<VerdictResult> {
  const serviceUrl = process.env.VERDICT_SERVICE_URL;
  if (!serviceUrl) return computeVerdictLocally(input);

  const token = process.env.SERVICE_AUTH_TOKEN;
  if (!token) {
    throw new Error('SERVICE_AUTH_TOKEN is required when VERDICT_SERVICE_URL is configured.');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5_000);
  try {
    const response = await fetch(new URL('/api/verdict/compute', serviceUrl), {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(input),
      signal: controller.signal,
    });

    if (!response.ok) {
      const details = (await response.text()).slice(0, 500);
      throw new Error(`Verdict service returned HTTP ${response.status}: ${details}`);
    }

    const result: unknown = await response.json();
    if (!isVerdictResult(result)) {
      throw new Error('Verdict service returned an invalid response payload.');
    }
    return result;
  } finally {
    clearTimeout(timeout);
  }
}
