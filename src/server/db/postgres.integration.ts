import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { closeDb, getDb } from './database';
import {
  claimWorkflowJob,
  completeWorkflowJob,
  enqueueWorkflowJob,
  failExpiredWorkflowJobs,
} from '../m3/workflowQueue';
import { appendTraceRecord, readRunTrace } from '../m13/agenticOps';
import type { TraceRecord } from '../schemas/contracts';

if (!process.env.DATABASE_URL?.trim()) {
  throw new Error('DATABASE_URL must point to a disposable PostgreSQL database.');
}

const db = getDb();

test('PostgreSQL migrations, parameterized CRUD, and transactions work', async () => {
  const userId = `pg_test_${crypto.randomUUID()}`;
  const runId = `run_pg_test_${crypto.randomUUID()}`;
  const expiredRunId = `run_pg_expired_${crypto.randomUUID()}`;
  const traceRunId = `run_pg_trace_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  let migrationsVerified = false;
  try {
    assert.equal(db.dialect, 'postgres');
    await db.healthCheck();

    const migrations = (
      await db.query<{ name: string }>(
        'SELECT name FROM schema_migrations ORDER BY name'
      )
    ).rows.map((row) => row.name);
    assert.ok(migrations.includes('001_initial.sql'));
    assert.ok(migrations.includes('002_indexes.sql'));
    assert.ok(migrations.includes('003_workflow_runs.sql'));
    assert.ok(migrations.includes('004_workflow_queue.sql'));
    assert.ok(migrations.includes('005_trace_records.sql'));
    migrationsVerified = true;

    const traceRecord: TraceRecord = {
      run_id: traceRunId,
      step_id: 1,
      parent_step: null,
      agent: 'verdict_engine',
      kind: 'decision',
      tool: 'compute_verdict',
      input: 'postgres_integration_test',
      output: 'GO (73.5, STABLE)',
      tokens_in: 0,
      tokens_out: 0,
      cost_usd: 0,
      latency_ms: 1,
      retries: 0,
      model: 'm11-deterministic',
      cache_hit: false,
      error: null,
      ts: now,
    };
    await appendTraceRecord(traceRecord);
    assert.deepEqual(await readRunTrace(traceRunId), [traceRecord]);

    const inserted = await db.query(
      'INSERT INTO users (id, email, name, hash, created_at) VALUES (?, ?, ?, ?, ?)',
      [userId, `${userId}@example.test`, 'PostgreSQL Integration', 'test-hash', now]
    );
    assert.equal(inserted.rowCount, 1);

    await assert.rejects(
      db.query(
        `INSERT INTO profiles
           (user_id, skills, hours_per_week, weeks_available, team_size, compute, goal, interests, profile_hash, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [`${userId}_missing`, '[]', 1, 1, 1, 'laptop', 'portfolio', '[]', 'missing', now]
      )
    );

    await db.transaction(async () => {
      await db.query(
        `INSERT INTO profiles
           (user_id, skills, hours_per_week, weeks_available, team_size, compute, goal, interests, profile_hash, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [userId, '["typescript"]', 12, 12, 1, 'laptop', 'portfolio', '["devtools"]', 'pg-test-hash', now]
      );
      await db.query(
        `INSERT INTO workflow_runs
           (run_id, user_id, workflow, status, state_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [runId, userId, 'validate', 'completed', '{"events":[]}', now, now]
      );
    });

    const profile = (
      await db.query<{ hours_per_week: number }>(
        'SELECT hours_per_week FROM profiles WHERE user_id = ?',
        [userId]
      )
    ).rows[0];
    assert.equal(profile.hours_per_week, 12);

    await Promise.all([
      enqueueWorkflowJob(runId, 'validate', { clarifiedDone: true }),
      enqueueWorkflowJob(runId, 'validate', { clarifiedDone: false }),
    ]);
    const claimedJobs = await Promise.all([
      claimWorkflowJob(),
      claimWorkflowJob(),
    ]);
    assert.ok(claimedJobs[0]);
    assert.ok(claimedJobs[1]);
    assert.notEqual(claimedJobs[0].jobId, claimedJobs[1].jobId);
    const concreteJobs = claimedJobs.filter(
      (job): job is NonNullable<typeof job> => job !== undefined
    );
    assert.equal(concreteJobs.length, 2);
    await Promise.all(concreteJobs.map((job) => completeWorkflowJob(job)));

    await db.query(
      `INSERT INTO workflow_runs
         (run_id, user_id, workflow, status, state_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        expiredRunId,
        userId,
        'validate',
        'running',
        JSON.stringify({
          runId: expiredRunId,
          userId,
          workflow: 'validate',
          status: 'running',
          spentUsd: 0.02,
          events: [],
        }),
        now,
        now,
      ]
    );
    await enqueueWorkflowJob(expiredRunId, 'validate', {});
    await db.query(
      `UPDATE workflow_jobs
       SET status = 'processing', lock_token = ?, locked_until = ?
       WHERE run_id = ?`,
      [crypto.randomUUID(), '2000-01-01T00:00:00.000Z', expiredRunId]
    );
    assert.deepEqual(await failExpiredWorkflowJobs(), [expiredRunId]);
    const expiredRun = (
      await db.query<{ status: string; state_json: string }>(
        'SELECT status, state_json FROM workflow_runs WHERE run_id = ?',
        [expiredRunId]
      )
    ).rows[0];
    assert.equal(expiredRun.status, 'failed');
    assert.match(JSON.parse(expiredRun.state_json).error, /lease expired/);

    await assert.rejects(
      db.transaction(async () => {
        await db.query(
          'INSERT INTO users (id, email, name, hash, created_at) VALUES (?, ?, ?, ?, ?)',
          [`${userId}_rollback`, `${userId}_rollback@example.test`, 'Rollback', 'test-hash', now]
        );
        throw new Error('force rollback');
      }),
      /force rollback/
    );
    const rolledBack = await db.query<{ id: string }>(
      'SELECT id FROM users WHERE id = ?',
      [`${userId}_rollback`]
    );
    assert.equal(rolledBack.rowCount, 0);
  } finally {
    try {
      if (migrationsVerified) {
        await db.query('DELETE FROM trace_records WHERE run_id = ?', [traceRunId]);
        await db.query('DELETE FROM traces_index WHERE run_id = ?', [expiredRunId]);
        await db.query('DELETE FROM workflow_jobs WHERE run_id = ?', [expiredRunId]);
        await db.query('DELETE FROM workflow_runs WHERE run_id = ?', [expiredRunId]);
        await db.query('DELETE FROM workflow_jobs WHERE run_id = ?', [runId]);
        await db.query('DELETE FROM workflow_runs WHERE run_id = ?', [runId]);
        await db.query('DELETE FROM users WHERE id = ?', [userId]);
        await db.query('DELETE FROM users WHERE id = ?', [`${userId}_rollback`]);
      }
    } finally {
      await closeDb();
    }
  }
});
