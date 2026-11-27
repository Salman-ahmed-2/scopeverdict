import test from 'node:test';
import assert from 'node:assert/strict';
import { appendTraceRecord, replayRunFromTrace, runEvaluationHarness } from './agenticOps';

test('M13 Evaluation harness achieves high agreement with zero False-GOs on expert NO-GO ideas', () => {
  const evalOut = runEvaluationHarness();
  assert.equal(evalOut.tuned.total, 12);
  assert.equal(evalOut.tuned.falseGoOnNoGo, 0);
  assert.ok(evalOut.tuned.agreement >= evalOut.baseline.agreement);
  assert.equal(evalOut.retrievalBenchmark.queriesEvaluated, 20);
});

test('M13 Trace JSONL append and deterministic replay work offline', () => {
  const runId = 'run_unit_replay_01';
  appendTraceRecord({
    run_id: runId,
    step_id: 1,
    parent_step: null,
    agent: 'verdict_engine',
    kind: 'decision',
    tool: 'compute_verdict',
    input: 'test_idea',
    output: 'GO (73.5, STABLE)',
    tokens_in: 0,
    tokens_out: 0,
    cost_usd: 0,
    latency_ms: 4,
    retries: 0,
    model: 'm11-deterministic',
    cache_hit: false,
    error: null,
    ts: new Date().toISOString(),
  });

  const replay = replayRunFromTrace(runId);
  assert.equal(replay.ok, true);
  assert.ok(replay.replayed_steps >= 1);
  assert.equal(replay.deterministic_verdict_verified, true);
});
