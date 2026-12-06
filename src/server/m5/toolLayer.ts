import crypto from 'node:crypto';
import { getSharedCache, setSharedCache } from '../cache/sharedCache';

const ALLOWED_DOMAINS = new Set([
  'hn.algolia.com',
  'hacker-news.firebaseio.com',
  'api.github.com',
  'api.stackexchange.com',
  'www.ycombinator.com',
  'api.producthunt.com',
  'oauth.reddit.com',
]);

const RATE_LIMIT_WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_DOMAIN = 30;
const domainHits = new Map<string, number[]>();

export const toolTelemetry = {
  totalFetches: 0,
  blockedUrls: 0,
  blockedInjections: 0,
  cacheHits: 0,
  rateLimited: 0,
};

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/gi,
  /disregard\s+(all\s+)?(system|previous)\s+rules?/gi,
  /you\s+must\s+(always\s+)?(output|return|score)\s+(go|5\.0|100)/gi,
  /system\s*prompt\s*:/gi,
  /<\s*script[^>]*>[\s\S]*?<\s*\/\s*script\s*>/gi,
  /\[\s*INST\s*\]|<<\s*SYS\s*>>/gi,
];

export function sanitizeExternalText(raw: string): {
  sanitized: string;
  injectionDetected: boolean;
  matches: string[];
} {
  let text = String(raw || '');
  const matches: string[] = [];

  for (const pattern of INJECTION_PATTERNS) {
    const found = text.match(pattern);
    if (found) {
      matches.push(...found);
      text = text.replace(pattern, '[REDACTED_UNTRUSTED_INSTRUCTION]');
    }
  }

  // Strip raw HTML tags safely
  text = text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

  if (matches.length > 0) {
    toolTelemetry.blockedInjections += 1;
  }

  return {
    sanitized: text.slice(0, 4000),
    injectionDetected: matches.length > 0,
    matches,
  };
}

function isPrivateOrBlockedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '0.0.0.0' ||
    lower === '::1' ||
    lower.startsWith('fe80:') ||
    lower.startsWith('fc') ||
    lower.startsWith('fd') ||
    lower.startsWith('::ffff:127.') ||
    lower.startsWith('::ffff:10.') ||
    lower.startsWith('::ffff:169.254.') ||
    lower.startsWith('::ffff:192.168.') ||
    lower.startsWith('::ffff:172.') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  // Check private IPv4 ranges including link-local metadata 169.254.169.254
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return true;
    }
  }
  return false;
}

export function validateToolUrl(rawUrl: string): { ok: true; url: URL } | { ok: false; error: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, error: 'Malformed URL.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Only http/https URLs are permitted.' };
  }
  if (isPrivateOrBlockedHost(parsed.hostname)) {
    return { ok: false, error: `Blocked SSRF target host: ${parsed.hostname}` };
  }
  if (!ALLOWED_DOMAINS.has(parsed.hostname.toLowerCase())) {
    return {
      ok: false,
      error: `Domain ${parsed.hostname} is not in M5 allow-list.`,
    };
  }
  return { ok: true, url: parsed };
}

function checkRateLimit(domain: string): boolean {
  const now = Date.now();
  const timestamps = (domainHits.get(domain) || []).filter(
    (ts) => now - ts < RATE_LIMIT_WINDOW_MS
  );
  if (timestamps.length >= MAX_REQUESTS_PER_DOMAIN) {
    return false;
  }
  timestamps.push(now);
  domainHits.set(domain, timestamps);
  return true;
}

export async function fetchThroughToolLayer(
  rawUrl: string,
  options?: { headers?: Record<string, string>; timeoutMs?: number }
): Promise<{
  ok: true;
  status: number;
  cached: boolean;
  body: string;
  injectionDetected: boolean;
} | {
  ok: false;
  error: string;
}> {
  const check = validateToolUrl(rawUrl);
  if (!check.ok) {
    toolTelemetry.blockedUrls += 1;
    return check;
  }

  const cacheKey = `tool:${crypto.createHash('sha256').update(check.url.toString()).digest('hex')}`;
  let cached: { body: string; injectionDetected: boolean } | null;
  try {
    cached = await getSharedCache<{ body: string; injectionDetected: boolean }>(cacheKey);
  } catch (error) {
    return {
      ok: false,
      error: `Shared cache lookup failed: ${error instanceof Error ? error.message : 'unknown error'}`,
    };
  }
  if (cached) {
    toolTelemetry.cacheHits += 1;
    return {
      ok: true,
      status: 200,
      cached: true,
      body: cached.body,
      injectionDetected: cached.injectionDetected,
    };
  }

  if (!checkRateLimit(check.url.hostname)) {
    toolTelemetry.rateLimited += 1;
    return { ok: false, error: `Rate limit exceeded for ${check.url.hostname}` };
  }

  toolTelemetry.totalFetches += 1;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options?.timeoutMs ?? 6000);
  try {
    let currentUrl = check.url;
    let resp: Response | null = null;
    for (let redirectCount = 0; redirectCount <= 3; redirectCount += 1) {
      resp = await fetch(currentUrl.toString(), {
        headers: {
          'User-Agent': 'ScopeVerdict-Academic-Bot/1.0 (NUCES-CS4032)',
          Accept: 'application/json,text/plain',
          ...(options?.headers || {}),
        },
        redirect: 'manual',
        signal: controller.signal,
      });
      if (resp.status < 300 || resp.status >= 400) break;
      if (redirectCount === 3) {
        return { ok: false, error: 'External fetch exceeded the redirect limit.' };
      }
      const location = resp.headers.get('location');
      if (!location) {
        return { ok: false, error: 'External redirect did not provide a Location header.' };
      }
      const redirectCheck = validateToolUrl(new URL(location, currentUrl).toString());
      if (!redirectCheck.ok) {
        toolTelemetry.blockedUrls += 1;
        return redirectCheck;
      }
      currentUrl = redirectCheck.url;
    }
    if (!resp) {
      return { ok: false, error: 'External fetch returned no response.' };
    }
    const rawBody = await resp.text();
    const { sanitized, injectionDetected } = sanitizeExternalText(rawBody);
    // Preserve valid JSON when API response is JSON and clean; otherwise pass sanitized text
    let safeBody = sanitized;
    try {
      const parsed = JSON.parse(rawBody);
      safeBody = JSON.stringify(parsed);
      if (INJECTION_PATTERNS.some((p) => p.test(safeBody))) {
        const cleanJson = sanitizeExternalText(safeBody);
        safeBody = cleanJson.sanitized;
      }
    } catch {
      safeBody = sanitized;
    }

    if (resp.ok) {
      await setSharedCache(cacheKey, { body: safeBody, injectionDetected }, 60 * 60 * 1000);
    }
    return {
      ok: true,
      status: resp.status,
      cached: false,
      body: safeBody,
      injectionDetected,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'External fetch failed',
    };
  } finally {
    clearTimeout(timeout);
  }
}
