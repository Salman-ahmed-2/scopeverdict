import { useEffect, useRef, useState } from 'react';
import { getAuthToken } from '../utils/apiClient';
import type { RunStatusResponse } from '../types/api';

interface LiveStep {
  step_id: number;
  agent: string;
  kind: string;
  tool: string;
  latency_ms: number;
  cost_usd: number;
  spent_usd: number;
  cache_hit: boolean;
  output: string;
}

interface LiveRunStreamProps {
  runId: string;
  runState: RunStatusResponse | null;
  onRefreshRun: () => void;
}

export function LiveRunStream({ runId, runState, onRefreshRun }: LiveRunStreamProps) {
  const [streamSteps, setStreamSteps] = useState<LiveStep[]>([]);
  const [connected, setConnected] = useState(false);
  const refreshRef = useRef(onRefreshRun);
  refreshRef.current = onRefreshRun;

  useEffect(() => {
    setStreamSteps([]);
    const token = getAuthToken();
    if (!runId || !token) return;

    let closed = false;
    const es = new EventSource(`/api/runs/${runId}/events?token=${encodeURIComponent(token)}`);
    setConnected(true);

    const handleStep = (e: MessageEvent) => {
      try {
        const parsed = JSON.parse(e.data) as { data: LiveStep };
        setStreamSteps((prev) => {
          if (prev.some((p) => p.step_id === parsed.data.step_id)) return prev;
          return [...prev, parsed.data];
        });
      } catch {
        // Ignore malformed SSE line
      }
    };

    const handleStateChange = () => {
      refreshRef.current();
    };

    const handleDone = () => {
      if (closed) return;
      closed = true;
      refreshRef.current();
      es.close();
      setConnected(false);
    };

    es.addEventListener('step', handleStep);
    es.addEventListener('question_required', handleStateChange);
    es.addEventListener('approval_required', handleStateChange);
    es.addEventListener('complete', handleDone);
    es.addEventListener('error', handleDone);

    return () => {
      closed = true;
      es.close();
      setConnected(false);
    };
  }, [runId]);

  const displayed =
    runState && runState.steps.length >= streamSteps.length
      ? runState.steps.map((s) => ({
          step_id: s.step_id,
          agent: s.agent,
          kind: s.kind,
          tool: s.tool,
          latency_ms: s.latency_ms,
          cost_usd: s.cost_usd,
          spent_usd: runState.spentUsd,
          cache_hit: s.cache_hit,
          output: s.output,
        }))
      : streamSteps;

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <h3 className="text-sm font-semibold text-slate-900">Live Agent Execution</h3>
          <span className="text-xs font-mono text-slate-500 tabular-nums">{runId}</span>
        </div>
        <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-slate-600">
          {connected && (runState?.status === 'running' || runState?.status === 'queued') && (
            <span className="inline-flex items-center gap-1.5 text-blue-700">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-600 animate-pulse" />
              Streaming
            </span>
          )}
          <span>Status: {runState?.status ?? 'running'}</span>
          <span>
            Spend: ${(runState?.spentUsd ?? 0).toFixed(4)} / ${(runState?.budgetLimitUsd ?? 0.15).toFixed(2)}
          </span>
        </div>
      </div>

      {displayed.length === 0 ? (
        <div className="p-4 text-sm text-slate-500">
          {runState?.status === 'queued' ? 'Waiting for an available workflow worker...' : 'Initializing agent pipeline...'}
        </div>
      ) : (
        <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
          {displayed.map((step) => (
            <div
              key={step.step_id}
              className="px-4 py-2.5 flex items-start justify-between gap-4 text-xs hover:bg-slate-50"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-slate-900 font-medium">
                  <span className="font-mono text-slate-400 tabular-nums">
                    {String(step.step_id).padStart(2, '0')}
                  </span>
                  <span>{step.agent}</span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span className="font-mono text-slate-600">{step.tool}</span>
                  {step.cache_hit && (
                    <>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="text-emerald-700 font-mono">cache hit</span>
                    </>
                  )}
                </div>
                <p className="text-slate-600 mt-0.5 truncate">{step.output}</p>
              </div>
              <div className="font-mono tabular-nums text-slate-500 shrink-0 text-right">
                <div>{step.latency_ms} ms</div>
                <div>${step.cost_usd.toFixed(5)}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
