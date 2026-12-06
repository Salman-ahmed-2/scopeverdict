import {
  fetchThroughToolLayer,
  type ToolFetchOptions,
  type ToolFetchResult,
} from './toolLayer';

const TOOL_SERVICE_TIMEOUT_MS = 12_000;
const MAX_SERVICE_RESPONSE_CHARS = 8 * 1024 * 1024;

function isToolFetchResult(value: unknown): value is ToolFetchResult {
  if (!value || typeof value !== 'object') return false;
  const result = value as Partial<ToolFetchResult>;
  if (result.ok === false) return typeof result.error === 'string';
  return (
    result.ok === true &&
    typeof result.status === 'number' &&
    typeof result.cached === 'boolean' &&
    typeof result.body === 'string' &&
    typeof result.injectionDetected === 'boolean'
  );
}

export async function fetchThroughConfiguredToolService(
  url: string,
  options?: ToolFetchOptions
): Promise<ToolFetchResult> {
  const serviceUrl = process.env.TOOLS_SERVICE_URL;
  if (!serviceUrl) return fetchThroughToolLayer(url, options);

  const token = process.env.SERVICE_AUTH_TOKEN;
  if (!token) {
    return {
      ok: false,
      error: 'SERVICE_AUTH_TOKEN is required when TOOLS_SERVICE_URL is configured.',
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TOOL_SERVICE_TIMEOUT_MS);
  try {
    const response = await fetch(new URL('/api/tools/fetch', serviceUrl), {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        url,
        timeoutMs: options?.timeoutMs,
        headers: options?.headers,
      }),
      signal: controller.signal,
    });
    const responseText = await response.text();
    if (responseText.length > MAX_SERVICE_RESPONSE_CHARS) {
      return { ok: false, error: 'Tools service response exceeded the size limit.' };
    }

    let payload: unknown;
    try {
      payload = JSON.parse(responseText);
    } catch {
      return { ok: false, error: `Tools service returned invalid JSON (HTTP ${response.status}).` };
    }
    if (!isToolFetchResult(payload)) {
      return { ok: false, error: `Tools service returned an invalid response (HTTP ${response.status}).` };
    }
    if ((payload.ok && response.status !== 200) || (!payload.ok && response.status !== 422)) {
      return { ok: false, error: `Tools service returned an unexpected HTTP ${response.status}.` };
    }
    return payload;
  } catch (error) {
    return {
      ok: false,
      error: controller.signal.aborted
        ? 'Tools service request timed out.'
        : `Tools service request failed: ${error instanceof Error ? error.message : 'unknown error'}`,
    };
  } finally {
    clearTimeout(timeout);
  }
}
