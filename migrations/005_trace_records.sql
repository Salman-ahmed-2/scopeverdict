CREATE TABLE IF NOT EXISTS trace_records (
  run_id TEXT NOT NULL,
  step_id INTEGER NOT NULL,
  trace_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (run_id, step_id)
);

CREATE INDEX IF NOT EXISTS trace_records_created_idx
  ON trace_records (created_at DESC);
