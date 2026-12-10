import { useEffect, useState } from 'react';
import { Play, RefreshCw } from 'lucide-react';
import { apiRequest } from '../utils/apiClient';
import type { TraceRecord } from '../types/api';

interface OpsOverviewResponse {
  metrics: {
    runsTotal: number;
    avgCostPerRunUsd: number;
    avgLatencyMs: number;
    cacheStats: { entries: number; hits: number; misses: number; hitRate: number };
    toolStats: {
      totalFetches: number;
      blockedUrls: number;
      blockedInjections: number;
      cacheHits: number;
      rateLimited: number;
    };
    scorerStats: {
      totalCalls: number;
      schemaRetries: number;
      hostedFallbacks: number;
      abstentions: number;
    };
    approvalsCount: number;
    recentRuns: Array<{
      run_id: string;
      workflow: string;
      cost_usd: number;
      latency_ms: number;
      status: string;
      created_at: string;
    }>;
    registries: {
      rubricsVersion: string;
      verdictEngineVersion: string;
      prompts: { registry_version: string };
    };
  };
  drift: {
    generatedAt: string;
    alerts: string[];
    verdictDistribution: Array<{ verdict: string; count: number }>;
  };
  evaluation: {
    baseline: {
      agreement: number;
      correct: number;
      total: number;
      falseGoOnNoGo: number;
    };
    tuned: {
      agreement: number;
      correct: number;
      total: number;
      falseGoOnNoGo: number;
      confusionMatrix: Record<string, Record<string, number>>;
    };
    retrievalBenchmark: {
      queriesEvaluated: number;
      recallAt5: number;
      passedGate: boolean;
    };
    finetuneComparison: {
      dataset: { total_examples: number; human_checked_test: number; split_strategy: string };
      comparison: Array<{
        model: string;
        mae: number;
        within_1_pt: number;
        valid_json_rate: number;
        real_evidence_rate: number;
        latency_ms: number;
        cost_per_score_usd: number;
      }>;
      failure_case: {
        idea: string;
        dimension: string;
        expected_score: number;
        finetuned_score: number;
        hosted_score: number;
        explanation: string;
      };
    };
  };
}

export function AgenticOpsView() {
  const [data, setData] = useState<OpsOverviewResponse | null>(null);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [traceSteps, setTraceSteps] = useState<TraceRecord[]>([]);
  const [replayNote, setReplayNote] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function loadOverview() {
    setLoading(true);
    try {
      const res = await apiRequest<OpsOverviewResponse>('/api/ops/overview');
      setData(res);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadOverview();
  }, []);

  async function handleInspectTrace(runId: string) {
    setSelectedRunId(runId);
    setReplayNote(null);
    const res = await apiRequest<{ steps: TraceRecord[] }>(`/api/ops/traces/${runId}`);
    setTraceSteps(res.steps);
  }

  async function handleReplay(runId: string) {
    const res = await apiRequest<{
      ok: boolean;
      steps: TraceRecord[];
      note: string;
    }>(`/api/ops/replay/${runId}`, { method: 'POST' });
    setSelectedRunId(runId);
    setTraceSteps(res.steps);
    setReplayNote(res.note);
  }

  if (loading || !data) {
    return <div className="p-8 text-sm text-slate-500">Loading AgenticOps telemetry...</div>;
  }

  const { metrics, drift, evaluation } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            AgenticOps, Evaluation &amp; Calibration (M10t / M13)
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Registries: Engine {metrics.registries.verdictEngineVersion} · Rubrics {metrics.registries.rubricsVersion} · Prompts {metrics.registries.prompts.registry_version}
          </p>
          <p className="text-xs text-amber-800 mt-2">
            Prototype telemetry only. Evaluation and fine-tuning figures are local fixture results, not production accuracy or service guarantees.
          </p>
        </div>
        <button
          type="button"
          onClick={loadOverview}
          className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh Telemetry
        </button>
      </div>

      {/* Telemetry KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Avg Cost / Run</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            ${metrics.avgCostPerRunUsd.toFixed(5)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Avg Run Latency</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {metrics.avgLatencyMs} ms
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Cache Hit Rate</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {Math.round(metrics.cacheStats.hitRate * 100)}%
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Blocked Injections</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {metrics.toolStats.blockedInjections}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Fallbacks / Approvals</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {metrics.scorerStats.hostedFallbacks} / {metrics.approvalsCount}
          </div>
        </div>
      </div>

      {/* Traces & Replay */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Run Traces &amp; Deterministic Replay</h2>
          <span className="text-xs text-slate-500">Persisted SQL trace records</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500 bg-slate-50">
                <th className="py-2.5 px-5">Run ID</th>
                <th className="py-2.5 px-4">Workflow</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Cost</th>
                <th className="py-2.5 px-4 text-right">Latency</th>
                <th className="py-2.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {metrics.recentRuns.map((r) => (
                <tr key={r.run_id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-5 font-mono text-xs text-slate-900">{r.run_id}</td>
                  <td className="py-2.5 px-4 text-xs text-slate-700">{r.workflow}</td>
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-700">{r.status}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs">
                    ${r.cost_usd.toFixed(5)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs">
                    {r.latency_ms} ms
                  </td>
                  <td className="py-2.5 px-5 text-right space-x-3">
                    <button
                      type="button"
                      onClick={() => handleInspectTrace(r.run_id)}
                      className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
                    >
                      Inspect
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReplay(r.run_id)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-800 hover:underline whitespace-nowrap"
                    >
                      <Play className="w-3 h-3" />
                      Replay
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {selectedRunId && (
          <div className="border-t border-slate-200 bg-slate-50 p-4 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-900">
              <span>Trace Steps for {selectedRunId}</span>
              {replayNote && <span className="font-mono text-emerald-700">{replayNote}</span>}
            </div>
            {traceSteps.length === 0 ? (
              <p className="text-xs text-slate-500">No trace records recorded for this run ID.</p>
            ) : (
              <div className="space-y-1.5">
                {traceSteps.map((s) => (
                  <div
                    key={s.step_id}
                    className="bg-white border border-slate-200 rounded px-3 py-2 text-xs flex justify-between gap-4"
                  >
                    <div>
                      <span className="font-mono text-slate-500">#{s.step_id}</span>{' '}
                      <span className="font-semibold text-slate-900">{s.agent}</span>{' '}
                      <span className="font-mono text-slate-500">({s.tool})</span>: {s.output}
                    </div>
                    <div className="font-mono tabular-nums text-slate-500 shrink-0">
                      {s.model} · {s.latency_ms}ms
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Verdict Calibration & Confusion Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">
            Verdict Calibration (Labelled Benchmark: {evaluation.tuned.total} Ideas)
          </h2>
          <div className="grid grid-cols-2 gap-4 text-xs">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded">
              <div className="text-slate-500">Baseline Rules</div>
              <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">
                {Math.round(evaluation.baseline.agreement * 100)}% agreement
              </div>
              <div className="text-red-700 font-mono mt-0.5">
                False-GO on NO-GO: {evaluation.baseline.falseGoOnNoGo}
              </div>
            </div>
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded">
              <div className="text-emerald-800">Tuned ConfigMap (r5)</div>
              <div className="text-lg font-bold font-mono tabular-nums text-emerald-950 mt-1">
                {Math.round(evaluation.tuned.agreement * 100)}% agreement
              </div>
              <div className="text-emerald-800 font-mono mt-0.5">
                False-GO on NO-GO: {evaluation.tuned.falseGoOnNoGo}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-1.5 pr-2">Expected \ Pred</th>
                  <th className="py-1.5 px-2 text-right">GO</th>
                  <th className="py-1.5 px-2 text-right">PIVOT</th>
                  <th className="py-1.5 px-2 text-right">NO-GO</th>
                  <th className="py-1.5 pl-2 text-right">INSUFF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(['GO', 'PIVOT', 'NO-GO', 'INSUFFICIENT_EVIDENCE'] as const).map((rowLabel) => {
                  const row = evaluation.tuned.confusionMatrix[rowLabel] || {};
                  return (
                    <tr key={rowLabel}>
                      <td className="py-1.5 pr-2 text-slate-700">{rowLabel}</td>
                      <td className="py-1.5 px-2 text-right">{row.GO ?? 0}</td>
                      <td className="py-1.5 px-2 text-right">{row.PIVOT ?? 0}</td>
                      <td className="py-1.5 px-2 text-right">{row['NO-GO'] ?? 0}</td>
                      <td className="py-1.5 pl-2 text-right">{row.INSUFFICIENT_EVIDENCE ?? 0}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Drift Report */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Drift &amp; Retrieval Gate Report</h2>
          <p className="text-xs text-slate-500 font-mono">
            Generated {new Date(drift.generatedAt).toLocaleString()} · Local verdict distribution
          </p>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded text-xs space-y-1">
            <div className="font-semibold text-slate-900">
              Retrieval Quality Gate ({evaluation.retrievalBenchmark.queriesEvaluated} Queries)
            </div>
            <div className="font-mono text-slate-700">
              Recall@5: {(evaluation.retrievalBenchmark.recallAt5 * 100).toFixed(1)}% · Status:{' '}
              {evaluation.retrievalBenchmark.passedGate ? 'PASSED' : 'FAILED'}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-700">Verdict Distribution</div>
            <div className="flex flex-wrap gap-3 text-xs font-mono">
              {drift.verdictDistribution.map((d) => (
                <span key={d.verdict} className="px-2.5 py-1 bg-slate-100 rounded text-slate-800">
                  {d.verdict}: {d.count}
                </span>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-medium text-slate-700">Active Drift Alerts</div>
            {drift.alerts.length === 0 ? (
              <p className="text-xs text-slate-500">No freshness or distribution drift alerts.</p>
            ) : (
              drift.alerts.map((a, i) => (
                <p key={i} className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-3 py-1.5">
                  {a}
                </p>
              ))
            )}
          </div>
        </div>
      </div>

      {/* M10t Fine-Tuning Comparison */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">
            M10t Fine-Tuning Comparison ({evaluation.finetuneComparison.dataset.total_examples} Examples, {evaluation.finetuneComparison.dataset.human_checked_test} Human-Checked Test)
          </h2>
          <span className="text-xs font-mono text-slate-500">
            Split: {evaluation.finetuneComparison.dataset.split_strategy}
          </span>
        </div>
        <p className="text-xs text-slate-600">
          Fine-tuned QLoRA (<code className="font-mono">scorer-lora-m10</code>) metrics are measured on the 60-example held-out split; base and hosted rows are reference baselines.
        </p>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 bg-slate-50">
                <th className="py-2 px-4">Model</th>
                <th className="py-2 px-4 text-right">MAE</th>
                <th className="py-2 px-4 text-right">Within 1 Pt</th>
                <th className="py-2 px-4 text-right">Valid JSON</th>
                <th className="py-2 px-4 text-right">Real Evidence IDs</th>
                <th className="py-2 px-4 text-right">Latency</th>
                <th className="py-2 px-4 text-right">Cost / Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
              {evaluation.finetuneComparison.comparison.map((row) => (
                <tr key={row.model}>
                  <td className="py-2.5 px-4 font-sans font-medium text-slate-900">{row.model}</td>
                  <td className="py-2.5 px-4 text-right">{row.mae.toFixed(2)}</td>
                  <td className="py-2.5 px-4 text-right">{(row.within_1_pt * 100).toFixed(1)}%</td>
                  <td className="py-2.5 px-4 text-right">{(row.valid_json_rate * 100).toFixed(1)}%</td>
                  <td className="py-2.5 px-4 text-right">{(row.real_evidence_rate * 100).toFixed(1)}%</td>
                  <td className="py-2.5 px-4 text-right">{row.latency_ms} ms</td>
                  <td className="py-2.5 px-4 text-right">${row.cost_per_score_usd.toFixed(5)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="p-3 bg-slate-50 border border-slate-200 rounded text-xs space-y-1">
          <div className="font-semibold text-slate-900">
            Failure Case Analysis: {evaluation.finetuneComparison.failure_case.idea} ({evaluation.finetuneComparison.failure_case.dimension})
          </div>
          <p className="text-slate-700">{evaluation.finetuneComparison.failure_case.explanation}</p>
        </div>
      </div>
    </div>
  );
}
