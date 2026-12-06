import crypto from 'node:crypto';
import { getDb } from '../db/database';

export interface WorkflowJob {
  jobId: string;
  runId: string;
  workflow: 'discover' | 'validate';
  payload: Record<string, unknown>;
  lockToken: string;
}

interface WorkflowJobRow {
  job_id: string;
  run_id: string;
  workflow: 'discover' | 'validate';
  payload_json: string;
}

interface InterruptedRunSnapshot {
  status: string;
  userId: string;
  workflow: 'discover' | 'validate';
  spentUsd: number;
  error?: string;
  events: Array<{ type: string; ts: string; data: Record<string, unknown> }>;
}

const LEASE_MS = 60_000;

export async function enqueueWorkflowJob(
  runId: string,
  workflow: WorkflowJob['workflow'],
  payload: Record<string, unknown>
): Promise<void> {
  const now = new Date().toISOString();
  await getDb().query(
    `INSERT INTO workflow_jobs
       (job_id, run_id, workflow, payload_json, status, attempts, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'queued', 0, ?, ?)`,
    [`job_${crypto.randomUUID()}`, runId, workflow, JSON.stringify(payload), now, now]
  );
}

export async function claimWorkflowJob(): Promise<WorkflowJob | undefined> {
  const db = getDb();
  if (db.dialect !== 'postgres') return undefined;

  return db.transaction(async () => {
    const candidate = (
      await db.query<WorkflowJobRow>(
        `SELECT job_id, run_id, workflow, payload_json
         FROM workflow_jobs
         WHERE status = 'queued'
         ORDER BY created_at, job_id
         LIMIT 1
         FOR UPDATE SKIP LOCKED
         `
      )
    ).rows[0];
    if (!candidate) return undefined;

    const lockToken = crypto.randomUUID();
    const now = new Date().toISOString();
    const lockedUntil = new Date(Date.now() + LEASE_MS).toISOString();
    const updated = await db.query(
      `UPDATE workflow_jobs
       SET status = 'processing', attempts = attempts + 1,
           lock_token = ?, locked_until = ?, updated_at = ?
       WHERE job_id = ? AND status = 'queued'`,
      [lockToken, lockedUntil, now, candidate.job_id]
    );
    if (updated.rowCount !== 1) return undefined;

    return {
      jobId: candidate.job_id,
      runId: candidate.run_id,
      workflow: candidate.workflow,
      payload: JSON.parse(candidate.payload_json) as Record<string, unknown>,
      lockToken,
    };
  });
}

export async function renewWorkflowJobLease(job: WorkflowJob): Promise<boolean> {
  const now = new Date().toISOString();
  const lockedUntil = new Date(Date.now() + LEASE_MS).toISOString();
  const result = await getDb().query(
    `UPDATE workflow_jobs
     SET locked_until = ?, updated_at = ?
     WHERE job_id = ? AND status = 'processing' AND lock_token = ?
       AND locked_until >= ?`,
    [lockedUntil, now, job.jobId, job.lockToken, now]
  );
  return result.rowCount === 1;
}

export async function completeWorkflowJob(job: WorkflowJob): Promise<void> {
  const result = await getDb().query(
    `UPDATE workflow_jobs
     SET status = 'completed', lock_token = NULL, locked_until = NULL,
         updated_at = ?
     WHERE job_id = ? AND status = 'processing' AND lock_token = ?
       AND locked_until >= ?`,
    [new Date().toISOString(), job.jobId, job.lockToken, new Date().toISOString()]
  );
  if (result.rowCount !== 1) {
    throw new Error(`Workflow worker no longer owns job ${job.jobId}.`);
  }
}

export async function failWorkflowJob(job: WorkflowJob, error: string): Promise<boolean> {
  const now = new Date().toISOString();
  const result = await getDb().query(
    `UPDATE workflow_jobs
     SET status = 'failed', last_error = ?, lock_token = NULL,
         locked_until = NULL, updated_at = ?
     WHERE job_id = ? AND status = 'processing' AND lock_token = ?
       AND locked_until >= ?`,
    [error, now, job.jobId, job.lockToken, now]
  );
  return result.rowCount === 1;
}

export async function failExpiredWorkflowJobs(): Promise<string[]> {
  const db = getDb();
  if (db.dialect !== 'postgres') return [];
  const now = new Date().toISOString();

  return db.transaction(async () => {
    const expired = (
      await db.query<{ job_id: string; run_id: string }>(
        `SELECT job_id, run_id
         FROM workflow_jobs
         WHERE status = 'processing' AND locked_until < ?
         ORDER BY locked_until
         FOR UPDATE SKIP LOCKED`,
        [now]
      )
    ).rows;
    const failedRuns: string[] = [];

    for (const job of expired) {
      const row = (
        await db.query<{ state_json: string }>(
          'SELECT state_json FROM workflow_runs WHERE run_id = ?',
          [job.run_id]
        )
      ).rows[0];
      if (row) {
        const state = JSON.parse(row.state_json) as InterruptedRunSnapshot;
        if (state.status === 'running' || state.status === 'queued') {
          const error = 'Workflow worker lease expired; the run was stopped to avoid replaying side effects.';
          state.status = 'failed';
          state.error = error;
          state.events ??= [];
          state.events.push({
            type: 'error',
            ts: now,
            data: { error },
          });
          await db.query(
            `UPDATE workflow_runs
             SET status = 'failed', state_json = ?, updated_at = ?
             WHERE run_id = ?`,
            [JSON.stringify(state), now, job.run_id]
          );
          await db.query(
            `INSERT INTO traces_index
               (run_id, user_id, workflow, cost_usd, latency_ms, status, created_at)
             VALUES (?, ?, ?, ?, 0, 'failed', ?)
             ON CONFLICT(run_id) DO UPDATE SET
               cost_usd = excluded.cost_usd,
               latency_ms = excluded.latency_ms,
               status = excluded.status`,
            [job.run_id, state.userId, state.workflow, state.spentUsd, now]
          );
          failedRuns.push(job.run_id);
        }
      }

      await db.query(
        `UPDATE workflow_jobs
         SET status = 'failed',
             last_error = 'Worker lease expired; automatic replay is disabled.',
             lock_token = NULL, locked_until = NULL, updated_at = ?
         WHERE job_id = ? AND status = 'processing'`,
        [now, job.job_id]
      );
    }

    return failedRuns;
  });
}
