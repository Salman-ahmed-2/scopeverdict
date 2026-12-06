import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveSessionSecret } from './authService';

test('requires a configured session secret in production', () => {
  assert.throws(
    () => resolveSessionSecret({ NODE_ENV: 'production' }),
    /SESSION_SECRET must be configured in production/
  );
});

test('rejects short production session secrets', () => {
  assert.throws(
    () => resolveSessionSecret({
      NODE_ENV: 'production',
      SESSION_SECRET: 'too-short',
    }),
    /at least 32 bytes/
  );
});

test('accepts a sufficiently long production session secret', () => {
  const secret = 'a'.repeat(32);
  assert.equal(
    resolveSessionSecret({ NODE_ENV: 'production', SESSION_SECRET: secret }),
    secret
  );
});

test('generates an ephemeral secret when unset outside production', () => {
  const first = resolveSessionSecret({ NODE_ENV: 'development' });
  const second = resolveSessionSecret({ NODE_ENV: 'development' });
  assert.equal(first.length, 64);
  assert.notEqual(first, second);
});
