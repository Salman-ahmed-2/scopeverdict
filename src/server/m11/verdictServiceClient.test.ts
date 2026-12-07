import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import type { AddressInfo } from 'node:net';
import { createVerdictServiceApp } from '../../../services/verdict/server';
import { computeVerdict } from './verdictEngine';
import { computeVerdictWithConfiguredService } from './verdictServiceClient';
import type { DimensionName, DimensionScore, StudentProfile } from '../schemas/contracts';

const profile: StudentProfile = {
  user_id: 'service-test-user',
  skills: ['typescript'],
  hours_per_week: 10,
  weeks_available: 12,
  team_size: 1,
  compute: 'laptop',
  goal: 'portfolio',
  interests: ['devtools'],
};

const dimensions: DimensionName[] = [
  'demand_pain',
  'competition',
  'differentiation',
  'feasibility',
  'risk',
  'learning',
];

const input = {
  idea_id: 'idea-service-test',
  version: 1,
  run_id: 'run-service-test',
  profile,
  scores: dimensions.map(
    (dimension): DimensionScore => ({
      dimension,
      score: 3,
      confidence: 0.8,
      evidence_ids: ['card-test#c0'],
      features: {},
      reason: `Evidence supports ${dimension}.`,
      rubric_version: `${dimension}@v1`,
      model: 'test',
    })
  ),
  n_sources: 4,
  n_platforms: 2,
  estimated_hours: 100,
  risk_blocker: null,
  exact_clone_product: null,
};

test('configured verdict service returns the same deterministic result as the local engine', async () => {
  const token = 'service-test-secret';
  const server = createVerdictServiceApp(token).listen(0);
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  const previousUrl = process.env.VERDICT_SERVICE_URL;
  const previousToken = process.env.SERVICE_AUTH_TOKEN;
  process.env.VERDICT_SERVICE_URL = `http://127.0.0.1:${port}`;
  process.env.SERVICE_AUTH_TOKEN = token;

  try {
    const remote = await computeVerdictWithConfiguredService(input);
    assert.deepEqual(remote, computeVerdict(input));
  } finally {
    if (previousUrl === undefined) delete process.env.VERDICT_SERVICE_URL;
    else process.env.VERDICT_SERVICE_URL = previousUrl;
    if (previousToken === undefined) delete process.env.SERVICE_AUTH_TOKEN;
    else process.env.SERVICE_AUTH_TOKEN = previousToken;
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

test('verdict service rejects missing service authentication', async () => {
  const server = createVerdictServiceApp('expected-secret').listen(0);
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;

  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/verdict/compute`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    });
    assert.equal(response.status, 401);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});
