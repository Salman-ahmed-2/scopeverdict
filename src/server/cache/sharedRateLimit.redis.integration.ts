import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  checkSharedRateLimit,
  connectSharedCache,
  disconnectSharedCache,
} from './sharedCache';

if (!process.env.REDIS_URL?.trim()) {
  throw new Error('REDIS_URL must point to a disposable Redis instance.');
}

test('Redis rate limits enforce a shared atomic request window', async () => {
  await connectSharedCache();
  const key = `integration:${crypto.randomUUID()}`;
  try {
    const decisions = await Promise.all(
      Array.from({ length: 10 }, () => checkSharedRateLimit(key, 3, 60_000))
    );
    assert.equal(decisions.filter(Boolean).length, 3);
  } finally {
    await disconnectSharedCache();
  }
});
