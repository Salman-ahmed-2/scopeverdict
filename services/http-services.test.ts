import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, test } from 'node:test';
import type express from 'express';
import { createAgentOpsServiceApp } from './agentops/server';
import { createKnowledgeBaseServiceApp } from './kb/server';
import { createOrchestratorServiceApp } from './orchestrator/server';
import { createToolsServiceApp } from './tools/server';

const originalToken = process.env.SERVICE_AUTH_TOKEN;

beforeEach(() => {
  process.env.SERVICE_AUTH_TOKEN = 'service-test-token';
});

afterEach(() => {
  if (originalToken === undefined) delete process.env.SERVICE_AUTH_TOKEN;
  else process.env.SERVICE_AUTH_TOKEN = originalToken;
});

async function withServer(
  app: express.Express,
  run: (baseUrl: string) => Promise<void>
): Promise<void> {
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  const address = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

test('orchestrator exposes health and protects run endpoints', async () => {
  await withServer(createOrchestratorServiceApp(), async (baseUrl) => {
    const health = await fetch(`${baseUrl}/api/health`);
    assert.equal(health.status, 200);
    const unauthorized = await fetch(`${baseUrl}/api/runs/missing`);
    assert.equal(unauthorized.status, 401);
    const invalid = await fetch(`${baseUrl}/api/runs/discover`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer service-test-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ userId: 'user-1', nicheWish: '' }),
    });
    assert.equal(invalid.status, 400);
  });
});

test('tools service exposes health and validates fetch requests', async () => {
  await withServer(createToolsServiceApp(), async (baseUrl) => {
    const health = await fetch(`${baseUrl}/api/health`);
    assert.equal(health.status, 200);
    const unauthorized = await fetch(`${baseUrl}/api/tools/fetch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: 'https://example.com' }),
    });
    assert.equal(unauthorized.status, 401);
    const invalid = await fetch(`${baseUrl}/api/tools/fetch`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer service-test-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ url: '' }),
    });
    assert.equal(invalid.status, 400);
    const invalidHeaders = await fetch(`${baseUrl}/api/tools/fetch`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer service-test-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ url: 'https://api.github.com', headers: ['invalid'] }),
    });
    assert.equal(invalidHeaders.status, 400);
  });
});

test('knowledge base service exposes health and protects search', async () => {
  await withServer(createKnowledgeBaseServiceApp(), async (baseUrl) => {
    const health = await fetch(`${baseUrl}/api/health`);
    assert.equal(health.status, 200);
    const unauthorized = await fetch(`${baseUrl}/api/knowledge/stats`);
    assert.equal(unauthorized.status, 401);
    const invalid = await fetch(`${baseUrl}/api/knowledge/search`, {
      method: 'POST',
      headers: {
        authorization: 'Bearer service-test-token',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ query: '' }),
    });
    assert.equal(invalid.status, 400);
  });
});

test('AgentOps service exposes health and protects metrics', async () => {
  await withServer(createAgentOpsServiceApp(), async (baseUrl) => {
    const health = await fetch(`${baseUrl}/api/health`);
    assert.equal(health.status, 200);
    const unauthorized = await fetch(`${baseUrl}/api/ops/metrics`);
    assert.equal(unauthorized.status, 401);
    const invalid = await fetch(`${baseUrl}/api/ops/traces/run-1`, {
      headers: { authorization: 'Bearer service-test-token' },
    });
    assert.equal(invalid.status, 400);
  });
});
