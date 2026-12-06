import express from 'express';
import { pathToFileURL } from 'node:url';
import {
  answerRunQuestion,
  getRun,
  resolveRunApproval,
  startDiscoverRun,
  startValidateRun,
  startWorkflowWorker,
  subscribeToRun,
  type OrchestratorRun,
} from '../../src/server/m3/orchestrator';
import type { ValidationIdeaContext } from '../../src/server/m9/validationAgents';
import { connectSharedCache } from '../../src/server/cache/sharedCache';
import { getDb } from '../../src/server/db/database';
import { requireInternalServiceAuth } from '../internalAuth';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isValidateContext(value: unknown): value is ValidationIdeaContext {
  if (!isRecord(value)) return false;
  return (
    typeof value.title === 'string' &&
    typeof value.summary === 'string' &&
    typeof value.problem === 'string' &&
    typeof value.customer === 'string' &&
    Array.isArray(value.nicheTags) &&
    value.nicheTags.every((tag) => typeof tag === 'string') &&
    typeof value.estimatedHours === 'number' &&
    Number.isFinite(value.estimatedHours) &&
    typeof value.riskNotes === 'string' &&
    typeof value.deepSearch === 'boolean'
  );
}

function publicRun(run: OrchestratorRun): Omit<OrchestratorRun, 'subscribers'> {
  return {
    runId: run.runId,
    userId: run.userId,
    workflow: run.workflow,
    status: run.status,
    budgetLimitUsd: run.budgetLimitUsd,
    spentUsd: run.spentUsd,
    steps: run.steps,
    events: run.events,
    pendingQuestion: run.pendingQuestion,
    pendingApproval: run.pendingApproval,
    validateContext: run.validateContext,
    discoverResult: run.discoverResult,
    validateResult: run.validateResult,
    error: run.error,
  };
}

export function createOrchestratorServiceApp(): express.Express {
  const app = express();
  app.use(express.json({ limit: '128kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'scopeverdict-orchestrator' });
  });
  app.get('/api/ready', async (_req, res) => {
    try {
      await getDb().healthCheck();
      res.json({ ready: true });
    } catch (error) {
      console.error('Orchestrator readiness check failed:', error);
      res.status(503).json({ ready: false, error: 'Application database is unavailable.' });
    }
  });

  app.use('/api', requireInternalServiceAuth);

  app.post('/api/runs/discover', async (req, res) => {
    const body: unknown = req.body;
    if (
      !isRecord(body) ||
      typeof body.userId !== 'string' ||
      !body.userId.trim() ||
      typeof body.nicheWish !== 'string' ||
      !body.nicheWish.trim() ||
      body.nicheWish.length > 4000
    ) {
      res.status(400).json({ error: 'Provide a userId and a nicheWish of at most 4000 characters.' });
      return;
    }
    try {
      const run = await startDiscoverRun(body.userId, body.nicheWish);
      res.status(202).json(publicRun(run));
    } catch (error) {
      console.error('Discover run could not be started:', error);
      res.status(500).json({ error: 'Discover run could not be started.' });
    }
  });

  app.post('/api/runs/validate', async (req, res) => {
    const body: unknown = req.body;
    if (
      !isRecord(body) ||
      typeof body.userId !== 'string' ||
      !body.userId.trim() ||
      !isValidateContext(body.context) ||
      (body.skipClarify !== undefined && typeof body.skipClarify !== 'boolean')
    ) {
      res.status(400).json({ error: 'Provide a userId and a valid validation context.' });
      return;
    }
    try {
      const run = await startValidateRun(body.userId, body.context, {
        skipClarify: body.skipClarify as boolean | undefined,
      });
      res.status(202).json(publicRun(run));
    } catch (error) {
      console.error('Validation run could not be started:', error);
      res.status(500).json({ error: 'Validation run could not be started.' });
    }
  });

  app.get('/api/runs/:runId', async (req, res) => {
    try {
      const run = await getRun(req.params.runId);
      if (!run) {
        res.status(404).json({ error: 'Run not found.' });
        return;
      }
      res.json(publicRun(run));
    } catch (error) {
      console.error('Orchestrator run could not be loaded:', error);
      res.status(500).json({ error: 'Orchestrator run could not be loaded.' });
    }
  });

  app.get('/api/runs/:runId/events', async (req, res) => {
    try {
      if (!(await subscribeToRun(req.params.runId, res))) {
        res.status(404).json({ error: 'Run not found.' });
      }
    } catch (error) {
      console.error('Orchestrator run events could not be loaded:', error);
      res.status(500).json({ error: 'Orchestrator run events could not be loaded.' });
    }
  });

  app.post('/api/runs/:runId/question', async (req, res) => {
    try {
      const answer: unknown = req.body?.answer;
      if (typeof answer !== 'string' || !answer.trim() || answer.length > 2000) {
        res.status(400).json({ error: 'Provide a non-empty answer of at most 2000 characters.' });
        return;
      }
      if (!(await getRun(req.params.runId))) {
        res.status(404).json({ error: 'Run not found.' });
        return;
      }
      if (!(await answerRunQuestion(req.params.runId, answer))) {
        res.status(409).json({ error: 'Run is not waiting for a question answer.' });
        return;
      }
      res.status(202).json({ accepted: true });
    } catch (error) {
      console.error('Orchestrator question could not be processed:', error);
      res.status(500).json({ error: 'Orchestrator question could not be processed.' });
    }
  });

  app.post('/api/runs/:runId/approval', async (req, res) => {
    try {
      const decision: unknown = req.body?.decision;
      if (decision !== 'approve' && decision !== 'decline') {
        res.status(400).json({ error: 'decision must be approve or decline.' });
        return;
      }
      if (!(await getRun(req.params.runId))) {
        res.status(404).json({ error: 'Run not found.' });
        return;
      }
      if (!(await resolveRunApproval(req.params.runId, decision))) {
        res.status(409).json({ error: 'Run is not waiting for approval.' });
        return;
      }
      res.status(202).json({ accepted: true });
    } catch (error) {
      console.error('Orchestrator approval could not be processed:', error);
      res.status(500).json({ error: 'Orchestrator approval could not be processed.' });
    }
  });

  return app;
}

export async function startOrchestratorService(): Promise<void> {
  if (process.env.REDIS_URL) await connectSharedCache();
  await getDb().healthCheck();
  startWorkflowWorker();
  const port = Number(process.env.PORT || 8001);
  createOrchestratorServiceApp().listen(port, '0.0.0.0', () => {
    console.log(`Orchestrator service listening on port ${port}`);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startOrchestratorService().catch((error: unknown) => {
    console.error('Orchestrator service failed to start:', error);
    process.exitCode = 1;
  });
}
