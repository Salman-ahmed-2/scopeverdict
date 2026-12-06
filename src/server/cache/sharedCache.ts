import { createClient } from 'redis';
import { appCache } from './cache';

type RedisClient = ReturnType<typeof createClient>;

let redisClient: RedisClient | null = null;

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
