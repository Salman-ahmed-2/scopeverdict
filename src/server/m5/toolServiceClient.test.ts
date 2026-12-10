import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import type { AddressInfo } from 'node:net';
import { fetchThroughConfiguredToolService } from './toolServiceClient';

test('configured tools service receives authenticated fetches and optional upstream headers', async () => {
  const token = 'tool-service-test-token';
  let authorization = '';
  let requestBody = '';
  let responseStatus = 200;
  const server = createServer((request, response) => {
    authorization = request.headers.authorization ?? '';
    request.setEncoding('utf8');
    request.on('data', (chunk: string) => {
      requestBody += chunk;
    });
    request.on('end', () => {
      response.writeHead(responseStatus, { 'content-type': 'application/json' });
      response.end(JSON.stringify({
        ok: true,
        status: 200,
        cached: false,
        body: '{"items":[]}',
        injectionDetected: false,
      }));
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  const previousUrl = process.env.TOOLS_SERVICE_URL;
  const previousToken = process.env.SERVICE_AUTH_TOKEN;
  process.env.TOOLS_SERVICE_URL = `http://127.0.0.1:${port}`;
  process.env.SERVICE_AUTH_TOKEN = token;

  try {
    const result = await fetchThroughConfiguredToolService(
      'https://api.github.com/search/repositories?q=devtools',
      { headers: { Authorization: 'Bearer github-test-token' }, timeoutMs: 4000 }
    );
    assert.deepEqual(result, {
      ok: true,
      status: 200,
      cached: false,
      body: '{"items":[]}',
      injectionDetected: false,
    });
    assert.equal(authorization, `Bearer ${token}`);
    assert.deepEqual(JSON.parse(requestBody), {
      url: 'https://api.github.com/search/repositories?q=devtools',
      timeoutMs: 4000,
      headers: { Authorization: 'Bearer github-test-token' },
    });

    responseStatus = 500;
    const failedResult = await fetchThroughConfiguredToolService(
      'https://api.github.com/search/repositories?q=devtools'
    );
    assert.equal(failedResult.ok, false);
    if (!failedResult.ok) assert.match(failedResult.error, /unexpected HTTP 500/);
  } finally {
    if (previousUrl === undefined) delete process.env.TOOLS_SERVICE_URL;
    else process.env.TOOLS_SERVICE_URL = previousUrl;
    if (previousToken === undefined) delete process.env.SERVICE_AUTH_TOKEN;
    else process.env.SERVICE_AUTH_TOKEN = previousToken;
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

test('configured tools service does not silently fall back when internal auth is missing', async () => {
  const previousUrl = process.env.TOOLS_SERVICE_URL;
  const previousToken = process.env.SERVICE_AUTH_TOKEN;
  process.env.TOOLS_SERVICE_URL = 'http://127.0.0.1:1';
  delete process.env.SERVICE_AUTH_TOKEN;

  try {
    const result = await fetchThroughConfiguredToolService('not a valid URL');
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error, /SERVICE_AUTH_TOKEN is required/);
    }
  } finally {
    if (previousUrl === undefined) delete process.env.TOOLS_SERVICE_URL;
    else process.env.TOOLS_SERVICE_URL = previousUrl;
    if (previousToken === undefined) delete process.env.SERVICE_AUTH_TOKEN;
    else process.env.SERVICE_AUTH_TOKEN = previousToken;
  }
});
