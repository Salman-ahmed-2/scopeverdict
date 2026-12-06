import crypto from 'node:crypto';
import { lookup } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';
import {
  checkSharedRateLimit,
  getSharedCache,
  setSharedCache,
} from '../cache/sharedCache';

const ALLOWED_DOMAINS = new Set([
  'hn.algolia.com',
  'hacker-news.firebaseio.com',
  'api.github.com',
  'api.stackexchange.com',
  'www.ycombinator.com',
  'api.producthunt.com',
  'oauth.reddit.com',
]);

const MAX_REQUESTS_PER_DOMAIN = 30;
const MAX_RESPONSE_BYTES = 1024 * 1024;
const ROBOTS_CACHE_TTL_MS = 60 * 60 * 1000;
const TOOL_USER_AGENT = 'ScopeVerdict-Academic-Bot/1.0 (NUCES-CS4032)';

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

export function isPublicIPv4Address(address: string): boolean {
  if (isIP(address) !== 4) return false;
  const [a, b, c] = address.split('.').map(Number);
  const inRange = (first: number, second: number, third?: number): boolean =>
    a === first && b >= second && b <= (third ?? second);

  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    inRange(100, 64, 127) ||
    (a === 169 && b === 254) ||
    inRange(172, 16, 31) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224
  );
}

function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    (isIP(lower) !== 0 && !isPublicIPv4Address(lower))
  );
}

async function resolvePinnedAddress(hostname: string, timeoutMs: number): Promise<string> {
  if (isIP(hostname) === 4) {
    if (!isPublicIPv4Address(hostname)) {
      throw new Error(`Blocked non-public IPv4 address: ${hostname}`);
    }
    return hostname;
  }
  if (isIP(hostname) === 6 || isBlockedHostname(hostname)) {
    throw new Error(`Blocked non-public host: ${hostname}`);
  }

  let timeout: ReturnType<typeof setTimeout> | undefined;
  const addresses = await Promise.race([
    lookup(hostname, { all: true, family: 4, verbatim: true }),
    new Promise<never>((_, reject) => {
      timeout = setTimeout(
        () => reject(new Error(`External request timed out after ${timeoutMs}ms.`)),
        timeoutMs
      );
    }),
  ]).finally(() => clearTimeout(timeout));
  if (addresses.length === 0 || addresses.some(({ address }) => !isPublicIPv4Address(address))) {
    throw new Error(`DNS for ${hostname} did not resolve exclusively to public IPv4 addresses.`);
  }
  return addresses[0].address;
}

export async function readBoundedResponse(
  chunks: AsyncIterable<Buffer | string>,
  maxResponseBytes: number
): Promise<string> {
  const bodyChunks: Buffer[] = [];
  let receivedBytes = 0;
  for await (const chunk of chunks) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    receivedBytes += bytes.length;
    if (receivedBytes > maxResponseBytes) {
      throw new Error('External response exceeded the size limit.');
    }
    bodyChunks.push(bytes);
  }
  return Buffer.concat(bodyChunks).toString('utf8');
}

interface RobotsRule {
  path: string;
  allow: boolean;
}

interface RobotsGroup {
  userAgents: string[];
  rules: RobotsRule[];
}

export function isAllowedByRobotsTxt(
  robotsTxt: string,
  userAgent: string,
  targetUrl: URL
): boolean {
  const groups: RobotsGroup[] = [];
  let currentGroup: RobotsGroup | null = null;
  const lines = robotsTxt.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.split('#', 1)[0].trim();
    const separator = line.indexOf(':');
    if (separator < 0) continue;

    const directive = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();
    if (directive === 'user-agent' && value) {
      if (!currentGroup || currentGroup.rules.length > 0) {
        currentGroup = { userAgents: [], rules: [] };
        groups.push(currentGroup);
      }
      currentGroup.userAgents.push(value.toLowerCase());
    } else if (
      currentGroup &&
      currentGroup.userAgents.length > 0 &&
      (directive === 'allow' || directive === 'disallow') &&
      value.startsWith('/')
    ) {
      currentGroup.rules.push({ path: value, allow: directive === 'allow' });
    }
  }

  const normalizedUserAgent = userAgent.toLowerCase();
  const matchingGroups = groups
    .map((group) => ({
      group,
      specificity: Math.max(
        ...group.userAgents
          .filter((agent) => agent !== '*' && normalizedUserAgent.includes(agent))
          .map((agent) => agent.length),
        ...(group.userAgents.includes('*') ? [0] : [])
      ),
    }))
    .filter(({ specificity }) => specificity >= 0);
  if (matchingGroups.length === 0) return true;

  const highestSpecificity = Math.max(...matchingGroups.map(({ specificity }) => specificity));
  const rules = matchingGroups
    .filter(({ specificity }) => specificity === highestSpecificity)
    .flatMap(({ group }) => group.rules);
  const requestPath = `${targetUrl.pathname}${targetUrl.search}`;
  let bestMatch: { length: number; allow: boolean } | null = null;

  for (const rule of rules) {
    const terminalMatch = rule.path.endsWith('$');
    const rulePath = terminalMatch ? rule.path.slice(0, -1) : rule.path;
    const pattern = rulePath
      .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '.*');
    if (!new RegExp(`^${pattern}${terminalMatch ? '$' : ''}`).test(requestPath)) continue;

    const length = Buffer.byteLength(rulePath.replace(/\*/g, ''));
    if (
      !bestMatch ||
      length > bestMatch.length ||
      (length === bestMatch.length && rule.allow)
    ) {
      bestMatch = { length, allow: rule.allow };
    }
  }

  return bestMatch?.allow ?? true;
}

function robotsCacheKey(url: URL): string {
  return `robots:${url.origin}`;
}

async function checkRobotsPolicy(
  targetUrl: URL,
  deadline: number,
  userAgent: string
): Promise<{ allowed: true } | { allowed: false; error: string }> {
  const cacheKey = robotsCacheKey(targetUrl);
  let cached: { status: number; body: string } | null;
  try {
    cached = await getSharedCache<{ status: number; body: string }>(cacheKey);
  } catch (error) {
    return {
      allowed: false,
      error: `Shared robots cache lookup failed: ${error instanceof Error ? error.message : 'unknown error'}`,
    };
  }

  let policy = cached;
  if (!policy) {
    let robotsUrl = new URL('/robots.txt', targetUrl.origin);
    try {
      for (let redirectCount = 0; redirectCount <= 5; redirectCount += 1) {
        const remainingTimeout = deadline - Date.now();
        if (remainingTimeout <= 0) {
          throw new Error('Timed out while retrieving robots.txt.');
        }
        const pinnedAddress = await resolvePinnedAddress(robotsUrl.hostname, remainingTimeout);
        const response = await requestPinned(
          robotsUrl,
          pinnedAddress,
          deadline - Date.now(),
          MAX_RESPONSE_BYTES,
          {
            'User-Agent': userAgent,
            Accept: 'text/plain',
          }
        );

        if (response.status >= 300 && response.status < 400) {
          if (redirectCount === 5 || !response.headers.location) {
            throw new Error('robots.txt redirect limit exceeded or Location header missing.');
          }
          const redirectedUrl = new URL(response.headers.location, robotsUrl);
          const checkedUrl = validateToolUrl(redirectedUrl.toString());
          if (!checkedUrl.ok || redirectedUrl.origin !== targetUrl.origin) {
            throw new Error('robots.txt redirected outside the original origin.');
          }
          robotsUrl = checkedUrl.url;
          continue;
        }
        policy = { status: response.status, body: response.body };
        break;
      }
    } catch (error) {
      return {
        allowed: false,
        error: `Could not retrieve robots.txt: ${error instanceof Error ? error.message : 'unknown error'}`,
      };
    }

    if (!policy) {
      return { allowed: false, error: 'Could not retrieve robots.txt.' };
    }
    try {
      await setSharedCache(cacheKey, policy, ROBOTS_CACHE_TTL_MS);
    } catch (error) {
      return {
        allowed: false,
        error: `Shared robots cache write failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      };
    }
  }

  if (policy.status === 404 || policy.status === 410) return { allowed: true };
  if (policy.status < 200 || policy.status >= 300) {
    return {
      allowed: false,
      error: `robots.txt returned HTTP ${policy.status}; external fetch denied.`,
    };
  }
  if (!isAllowedByRobotsTxt(policy.body, userAgent, targetUrl)) {
    return { allowed: false, error: 'External fetch disallowed by robots.txt.' };
  }
  return { allowed: true };
}

function requestPinned(
  url: URL,
  pinnedAddress: string,
  timeoutMs: number,
  maxResponseBytes: number,
  headers: Record<string, string>
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const transport = url.protocol === 'https:' ? https : http;
    const request = transport.request(
      url,
      {
        method: 'GET',
        headers: {
          ...headers,
          'Accept-Encoding': 'identity',
        },
        lookup: (_hostname, _options, callback) => callback(null, pinnedAddress, 4),
      },
      (response) => {
        const contentLength = Number(response.headers['content-length']);
        if (Number.isFinite(contentLength) && contentLength > maxResponseBytes) {
          const error = new Error('External response exceeded the size limit.');
          response.destroy();
          request.destroy();
          reject(error);
          return;
        }

        void readBoundedResponse(response, maxResponseBytes).then(
          (body) => {
            resolve({
              status: response.statusCode ?? 502,
              headers: response.headers,
              body,
            });
          },
          (error: unknown) => {
            request.destroy();
            reject(error);
          }
        );
      }
    );

    const timeout = setTimeout(() => {
      request.destroy(new Error(`External request timed out after ${timeoutMs}ms.`));
    }, timeoutMs);
    request.once('close', () => clearTimeout(timeout));
    request.on('error', reject);
    request.end();
  });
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
  if (isBlockedHostname(parsed.hostname)) {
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

export interface ToolFetchOptions {
  headers?: Record<string, string>;
  timeoutMs?: number;
}

export type ToolFetchResult =
  | {
      ok: true;
      status: number;
      cached: boolean;
      body: string;
      injectionDetected: boolean;
    }
  | {
      ok: false;
      error: string;
    };

export async function fetchThroughToolLayer(
  rawUrl: string,
  options?: ToolFetchOptions
): Promise<ToolFetchResult> {
  const check = validateToolUrl(rawUrl);
  if (!check.ok) {
    toolTelemetry.blockedUrls += 1;
    return check;
  }

  const deadline = Date.now() + (options?.timeoutMs ?? 6000);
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
    const robotsPolicy = await checkRobotsPolicy(
      check.url,
      deadline,
      options?.headers?.['User-Agent'] ?? TOOL_USER_AGENT
    );
    if (!robotsPolicy.allowed) return { ok: false, error: robotsPolicy.error };
    toolTelemetry.cacheHits += 1;
    return {
      ok: true,
      status: 200,
      cached: true,
      body: cached.body,
      injectionDetected: cached.injectionDetected,
    };
  }

  let allowed: boolean;
  try {
    allowed = await checkSharedRateLimit(
      `tools:${check.url.hostname}`,
      MAX_REQUESTS_PER_DOMAIN,
      60_000
    );
  } catch (error) {
    return {
      ok: false,
      error: `Shared rate limiter failed: ${error instanceof Error ? error.message : 'unknown error'}`,
    };
  }
  if (!allowed) {
    toolTelemetry.rateLimited += 1;
    return { ok: false, error: `Rate limit exceeded for ${check.url.hostname}` };
  }

  toolTelemetry.totalFetches += 1;

  try {
    let currentUrl = check.url;
    let response: Awaited<ReturnType<typeof requestPinned>> | null = null;
    const requestHeaders = {
      'User-Agent': TOOL_USER_AGENT,
      Accept: 'application/json,text/plain',
      ...(options?.headers || {}),
    };
    for (let redirectCount = 0; redirectCount <= 3; redirectCount += 1) {
      const robotsPolicy = await checkRobotsPolicy(
        currentUrl,
        deadline,
        requestHeaders['User-Agent']
      );
      if (!robotsPolicy.allowed) return { ok: false, error: robotsPolicy.error };

      const remainingTimeout = deadline - Date.now();
      if (remainingTimeout <= 0) {
        throw new Error(`External request timed out after ${options?.timeoutMs ?? 6000}ms.`);
      }
      const pinnedAddress = await resolvePinnedAddress(currentUrl.hostname, remainingTimeout);
      const requestTimeout = deadline - Date.now();
      if (requestTimeout <= 0) {
        throw new Error(`External request timed out after ${options?.timeoutMs ?? 6000}ms.`);
      }
      response = await requestPinned(
        currentUrl,
        pinnedAddress,
        requestTimeout,
        MAX_RESPONSE_BYTES,
        requestHeaders
      );
      if (response.status < 300 || response.status >= 400) break;
      if (redirectCount === 3) {
        return { ok: false, error: 'External fetch exceeded the redirect limit.' };
      }
      const location = response.headers.location;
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
    if (!response) {
      return { ok: false, error: 'External fetch returned no response.' };
    }
    const rawBody = response.body;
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

    if (response.status >= 200 && response.status < 300) {
      await setSharedCache(cacheKey, { body: safeBody, injectionDetected }, 60 * 60 * 1000);
    }
    return {
      ok: true,
      status: response.status,
      cached: false,
      body: safeBody,
      injectionDetected,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'External fetch failed',
    };
  }
}
