import { createClient } from 'redis';
import crypto from 'node:crypto';
import { appCache } from './cache';

type RedisClient = ReturnType<typeof createClient>;

let redisClient: RedisClient | null = null;
const localRateLimits = new Map<string, number[]>();
let localRateLimitChecks = 0;

const RATE_LIMIT_SCRIPT = `
local nowParts = redis.call('TIME')
local now = (nowParts[1] * 1000) + math.floor(nowParts[2] / 1000)
local windowStart = now - tonumber(ARGV[1])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', windowStart)
local count = redis.call('ZCARD', KEYS[1])
if count >= tonumber(ARGV[2]) then
  return 0
end
redis.call('ZADD', KEYS[1], now, ARGV[3])
redis.call('PEXPIRE', KEYS[1], ARGV[1])
return 1
`;

export async function connectSharedCache(): Promise<void> {
  const url = process.env.REDIS_URL;
  if (!url || redisClient?.isReady) return;

  const client = createClient({ url });
  client.on('error', (error) => {
    console.error('Redis cache client error:', error);
  });
  await client.connect();
  redisClient = client;
}

export async function disconnectSharedCache(): Promise<void> {
  if (!redisClient) return;
  const client = redisClient;
  redisClient = null;
  await client.quit();
}

export async function getSharedCache<T>(key: string): Promise<T | null> {
  if (!process.env.REDIS_URL) return appCache.get<T>(key);
  if (!redisClient?.isReady) {
    throw new Error('Redis cache is configured but not connected.');
  }
  const value = await redisClient.get(key);
  return value === null ? null : (JSON.parse(value) as T);
}

export async function setSharedCache<T>(
  key: string,
  value: T,
  ttlMs: number
): Promise<void> {
  if (!process.env.REDIS_URL) {
    appCache.set(key, value, ttlMs);
    return;
  }
  if (!redisClient?.isReady) {
    throw new Error('Redis cache is configured but not connected.');
  }
  await redisClient.set(key, JSON.stringify(value), { PX: ttlMs });
}

export async function invalidateSharedCachePrefix(prefix: string): Promise<void> {
  if (!process.env.REDIS_URL) {
    appCache.invalidatePrefix(prefix);
    return;
  }
  if (!redisClient?.isReady) {
    throw new Error('Redis cache is configured but not connected.');
  }
  const keys: string[] = [];
  for await (const batch of redisClient.scanIterator({
    MATCH: `${prefix}*`,
    COUNT: 200,
  })) {
    keys.push(...batch);
  }
  for (const key of keys) {
    await redisClient.del(key);
  }
}

export async function checkSharedRateLimit(
  key: string,
  limit: number,
  windowMs: number
): Promise<boolean> {
  if (!Number.isInteger(limit) || limit < 1 || !Number.isInteger(windowMs) || windowMs < 1) {
    throw new Error('Rate limit and window must be positive integers.');
  }
  if (process.env.REDIS_URL) {
    if (!redisClient?.isReady) {
      throw new Error('Redis is configured but not connected for rate limiting.');
    }
    const allowed = await redisClient.eval(RATE_LIMIT_SCRIPT, {
      keys: [`scopeverdict:ratelimit:${key}`],
      arguments: [String(windowMs), String(limit), crypto.randomUUID()],
    });
    return Number(allowed) === 1;
  }

  const now = Date.now();
  localRateLimitChecks += 1;
  if (localRateLimitChecks % 256 === 0) {
    for (const [storedKey, timestamps] of localRateLimits) {
      if (!timestamps.some((timestamp) => now - timestamp < windowMs)) {
        localRateLimits.delete(storedKey);
      }
    }
  }
  const recent = (localRateLimits.get(key) || []).filter(
    (timestamp) => now - timestamp < windowMs
  );
  if (recent.length >= limit) {
    localRateLimits.set(key, recent);
    return false;
  }
  recent.push(now);
  localRateLimits.set(key, recent);
  return true;
}
