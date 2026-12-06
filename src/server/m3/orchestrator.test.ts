import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { getDb } from '../db/database';
import { getRun, startValidateRun, type OrchestratorRun } from './orchestrator';

const db = getDb();

test('persists run snapshots and buffered events while a run waits for input', async () => {
  const userId = `run_test_${crypto.randomUUID()}`;
  await db.query(
    'INSERT INTO users (id, email, name, hash, created_at) VALUES (?, ?, ?, ?, ?)',
    [userId, `${userId}@example.test`, 'Run Test', 'test-hash', new Date().toISOString()]
  );

  const run = await startValidateRun(userId, {
    title: 'Test workflow persistence',
    summary: 'A project used to verify persisted workflow state.',
    problem: 'Workflow state should survive a server restart.',
    customer: 'Test users',
    nicheTags: ['devtools'],
    estimatedHours: 120,
    riskNotes: '',
    deepSearch: false,
  });

  const deadline = Date.now() + 2_000;
  let current = await getRun(run.runId);
  while (current?.status === 'running' && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    current = await getRun(run.runId);
  }
  assert.equal(current?.status, 'awaiting_question');

  const saved = (
    await db.query<{ status: string; state_json: string }>(
      'SELECT status, state_json FROM workflow_runs WHERE run_id = ?',
      [run.runId]
    )
  ).rows[0];
  assert.ok(saved);
  assert.equal(saved.status, 'awaiting_question');
  const snapshot = JSON.parse(saved.state_json) as Omit<OrchestratorRun, 'subscribers'>;
  assert.equal(snapshot.pendingQuestion?.field, 'riskNotes');
  assert.ok(snapshot.events.some((event) => event.type === 'question_required'));
  assert.ok(snapshot.steps.length > 0);
});

test('restores persisted runs and records in-progress runs as interrupted', async () => {
  const runId = `run_restart_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  const snapshot: Omit<OrchestratorRun, 'subscribers'> = {
    runId,
    userId: 'restart-test-user',
    workflow: 'validate',
    status: 'running',
    budgetLimitUsd: 0.15,
    spentUsd: 0,
    steps: [],
    events: [],
    validateContext: {
      title: 'Restart test',
      summary: 'Persisted run state is loaded.',
      problem: 'Interrupted execution must not be reported as running.',
      customer: 'Test users',
      nicheTags: ['devtools'],
      estimatedHours: 120,
      riskNotes: 'Local test only',
      deepSearch: false,
    },
  };
  await db.query(
    `INSERT INTO workflow_runs
       (run_id, user_id, workflow, status, state_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      runId,
      snapshot.userId,
      snapshot.workflow,
      snapshot.status,
      JSON.stringify(snapshot),
      now,
      now,
    ]
  );

  const restored = await getRun(runId);
  assert.equal(restored?.status, 'failed');
  assert.match(restored?.error || '', /interrupted by a process restart/);
  assert.ok(restored?.events.some((event) => event.type === 'error'));

  const persisted = (
    await db.query<{ status: string }>(
      'SELECT status FROM workflow_runs WHERE run_id = ?',
      [runId]
    )
  ).rows[0];
  assert.equal(persisted.status, 'failed');
});

test('hydrates a paused run snapshot for later approval or clarification', async () => {
  const runId = `run_paused_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  const snapshot: Omit<OrchestratorRun, 'subscribers'> = {
    runId,
    userId: 'paused-test-user',
    workflow: 'validate',
    status: 'awaiting_question',
    budgetLimitUsd: 0.15,
    spentUsd: 0,
    steps: [],
    events: [{
      type: 'question_required',
      ts: now,
      data: { question: { field: 'riskNotes' } },
    }],
    pendingQuestion: {
      field: 'riskNotes',
      prompt: 'Does the MVP use private data or restricted APIs?',
      reason: 'Risk gate information is missing.',
    },
    validateContext: {
      title: 'Paused run test',
      summary: 'A paused run snapshot can be restored.',
      problem: 'The question should still be available after restart.',
      customer: 'Test users',
      nicheTags: ['devtools'],
      estimatedHours: 120,
      riskNotes: '',
      deepSearch: false,
    },
  };
  await db.query(
    `INSERT INTO workflow_runs
       (run_id, user_id, workflow, status, state_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      runId,
      snapshot.userId,
      snapshot.workflow,
      snapshot.status,
      JSON.stringify(snapshot),
      now,
      now,
    ]
  );

  const restored = await getRun(runId);
  assert.equal(restored?.status, 'awaiting_question');
  assert.equal(restored?.pendingQuestion?.field, 'riskNotes');
  assert.equal(restored?.events[0]?.type, 'question_required');
});
