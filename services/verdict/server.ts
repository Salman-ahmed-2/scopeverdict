import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import { pathToFileURL } from 'node:url';
import { computeVerdict, type VerdictInput } from '../../src/server/m11/verdictEngine';

function isVerdictInput(value: unknown): value is VerdictInput {
  if (!value || typeof value !== 'object') return false;
  const input = value as Partial<VerdictInput>;
  return (
    typeof input.idea_id === 'string' &&
    typeof input.version === 'number' &&
    typeof input.run_id === 'string' &&
    !!input.profile &&
    typeof input.profile === 'object' &&
    Array.isArray(input.scores) &&
    typeof input.n_sources === 'number' &&
    typeof input.n_platforms === 'number' &&
    typeof input.estimated_hours === 'number' &&
    (typeof input.risk_blocker === 'string' || input.risk_blocker === null) &&
    (typeof input.exact_clone_product === 'string' || input.exact_clone_product === null)
  );
}

function safeTokenEquals(provided: string, expected: string): boolean {
  const providedBuffer = Buffer.from(provided);
  const expectedBuffer = Buffer.from(expected);
  return (
    providedBuffer.length === expectedBuffer.length &&
    crypto.timingSafeEqual(providedBuffer, expectedBuffer)
  );
}

export function createVerdictServiceApp(token: string): express.Express {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'scopeverdict-verdict' });
  });

  app.post('/api/verdict/compute', (req, res) => {
    const authorization = req.header('authorization') || '';
    const prefix = 'Bearer ';
    if (
      !authorization.startsWith(prefix) ||
      !safeTokenEquals(authorization.slice(prefix.length), token)
    ) {
      res.status(401).json({ error: 'Unauthorized service request.' });
      return;
    }
    if (!isVerdictInput(req.body)) {
      res.status(400).json({ error: 'Invalid verdict input.' });
      return;
    }

    try {
      res.json(computeVerdict(req.body));
    } catch (error) {
      console.error('Verdict computation failed:', error);
      res.status(500).json({ error: 'Verdict computation failed.' });
    }
  });

  return app;
}

export function startVerdictService(): void {
  const token = process.env.SERVICE_AUTH_TOKEN;
  if (!token) {
    throw new Error('SERVICE_AUTH_TOKEN must be configured for the verdict service.');
  }
  const port = Number(process.env.PORT || 8006);
  createVerdictServiceApp(token).listen(port, '0.0.0.0', () => {
    console.log(`Verdict service listening on port ${port}`);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startVerdictService();
}
