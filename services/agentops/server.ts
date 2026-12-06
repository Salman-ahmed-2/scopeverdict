import express from 'express';
import { pathToFileURL } from 'node:url';
import {
  getAgenticMetrics,
  getDriftReport,
  readRunTrace,
  traceBelongsToUser,
} from '../../src/server/m13/agenticOps';
import { getDb } from '../../src/server/db/database';
import { requireInternalServiceAuth } from '../internalAuth';

export function createAgentOpsServiceApp(): express.Express {
  const app = express();

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'scopeverdict-agentops' });
  });
  app.get('/api/ready', async (_req, res) => {
    try {
      await getDb().healthCheck();
      res.json({ ready: true });
    } catch (error) {
      console.error('AgentOps readiness check failed:', error);
      res.status(503).json({ ready: false, error: 'Application database is unavailable.' });
    }
  });

  app.use('/api', requireInternalServiceAuth);
  app.get('/api/ops/metrics', async (_req, res) => {
    try {
      res.json(await getAgenticMetrics());
    } catch (error) {
      console.error('AgentOps metrics request failed:', error);
      res.status(500).json({ error: 'AgentOps metrics are unavailable.' });
    }
  });
  app.get('/api/ops/drift', async (_req, res) => {
    try {
      res.json(await getDriftReport());
    } catch (error) {
      console.error('AgentOps drift report failed:', error);
      res.status(500).json({ error: 'AgentOps drift report is unavailable.' });
    }
  });
  app.get('/api/ops/traces/:runId', async (req, res) => {
    const userId = req.query.userId;
    if (typeof userId !== 'string' || !userId.trim()) {
      res.status(400).json({ error: 'userId is required.' });
      return;
    }
    try {
      if (!(await traceBelongsToUser(req.params.runId, userId))) {
        res.status(404).json({ error: 'Trace not found.' });
        return;
      }
      res.json({ run_id: req.params.runId, steps: await readRunTrace(req.params.runId) });
    } catch (error) {
      console.error('AgentOps trace request failed:', error);
      res.status(500).json({ error: 'AgentOps trace is unavailable.' });
    }
  });

  return app;
}

export function startAgentOpsService(): void {
  const port = Number(process.env.PORT || 8007);
  createAgentOpsServiceApp().listen(port, '0.0.0.0', () => {
    console.log(`AgentOps service listening on port ${port}`);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startAgentOpsService();
}
