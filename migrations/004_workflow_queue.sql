CREATE TABLE IF NOT EXISTS workflow_jobs (
  job_id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  workflow TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  lock_token TEXT,
  locked_until TEXT,
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS workflow_jobs_claim_idx
  ON workflow_jobs (status, locked_until, created_at);

CREATE INDEX IF NOT EXISTS workflow_jobs_run_idx
  ON workflow_jobs (run_id, created_at DESC);
