import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { checkSharedRateLimit } from './sharedCache';

const originalRedisUrl = process.env.REDIS_URL;

test.beforeEach(() => {
  delete process.env.REDIS_URL;
});

test.afterEach(() => {
  if (originalRedisUrl === undefined) delete process.env.REDIS_URL;
  else process.env.REDIS_URL = originalRedisUrl;
});

test('local rate limits allow only the configured request count in a window', async () => {
  const key = `unit:${crypto.randomUUID()}`;
  assert.equal(await checkSharedRateLimit(key, 2, 60_000), true);
  assert.equal(await checkSharedRateLimit(key, 2, 60_000), true);
  assert.equal(await checkSharedRateLimit(key, 2, 60_000), false);
});

test('local rate-limit entries expire after the configured window', async () => {
  const key = `expiry:${crypto.randomUUID()}`;
  assert.equal(await checkSharedRateLimit(key, 1, 5), true);
  assert.equal(await checkSharedRateLimit(key, 1, 5), false);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(await checkSharedRateLimit(key, 1, 5), true);
});

test('configured but unavailable Redis fails closed for shared rate limits', async () => {
  const previousUrl = process.env.REDIS_URL;
  process.env.REDIS_URL = 'redis://127.0.0.1:1';
  try {
    await assert.rejects(
      checkSharedRateLimit(`redis-unavailable:${crypto.randomUUID()}`, 1, 60_000),
      /Redis is configured but not connected/
    );
  } finally {
    if (previousUrl === undefined) delete process.env.REDIS_URL;
    else process.env.REDIS_URL = previousUrl;
  }
});

test('rejects invalid rate-limit settings', async () => {
  await assert.rejects(checkSharedRateLimit('invalid', 0, 60_000), /positive integers/);
  await assert.rejects(checkSharedRateLimit('invalid', 1, 0), /positive integers/);
});
