import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowUpRight, Compass } from 'lucide-react';
import { apiRequest } from '../utils/apiClient';
import { LiveRunStream } from './LiveRunStream';
import { VerdictBadge } from './VerdictBadge';
import type { RunStatusResponse } from '../types/api';

interface DiscoverViewProps {
  onSelectIdea: (ideaId: string) => void;
  onIdeasChanged: () => void;
}

const PRESET_NICHES = ['devtools', 'ai-infra', 'edtech', 'security', 'fintech', 'climate'];

export function DiscoverView({ onSelectIdea, onIdeasChanged }: DiscoverViewProps) {
  const [nicheWish, setNicheWish] = useState('devtools');
  const [runId, setRunId] = useState<string | null>(null);
  const [runState, setRunState] = useState<RunStatusResponse | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onIdeasChangedRef = useRef(onIdeasChanged);
  onIdeasChangedRef.current = onIdeasChanged;
  const notifiedRunRef = useRef<string | null>(null);

  const refreshRun = useCallback(async () => {
    if (!runId) return;
    try {
      const state = await apiRequest<RunStatusResponse>(`/api/runs/${runId}`);
      setRunState(state);
      if (state.status === 'completed' && notifiedRunRef.current !== runId) {
        notifiedRunRef.current = runId;
        onIdeasChangedRef.current();
      }
    } catch {
      // Ignore transient poll errors
    }
  }, [runId]);

  useEffect(() => {
    if (!runId) return;
    if (runState?.status === 'completed' || runState?.status === 'failed') return;
    const timer = setInterval(() => {
      void refreshRun();
    }, 600);
    return () => clearInterval(timer);
  }, [runId, runState?.status, refreshRun]);

  async function handleDiscover(e: FormEvent) {
    e.preventDefault();
    setStarting(true);
    setError(null);
    setRunState(null);
    try {
      const res = await apiRequest<{ runId: string }>('/api/discover', {
        method: 'POST',
        body: JSON.stringify({ nicheWish }),
      });
      setRunId(res.runId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start Discover run');
    } finally {
      setStarting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Discover Project Ideas</h1>
        <p className="text-sm text-slate-600 mt-1">
          Niche Analyst (M7) and Ideator/Gap Analyst/Skeptic/Critic (M8+M12) synthesize and debate profile-fitted ideas from cited gaps.
        </p>
      </div>

      <form
        onSubmit={handleDiscover}
        className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 mr-1">Focus presets:</span>
          {PRESET_NICHES.map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setNicheWish(n)}
              className={`px-3 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                nicheWish === n
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {n}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            aria-label="Niche or problem focus"
            value={nicheWish}
            onChange={(e) => setNicheWish(e.target.value)}
            placeholder="Enter a niche or topic (e.g. devtools, postgres, edtech, prompt security)"
            className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <button
            type="submit"
            disabled={starting}
            className="px-5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Compass className="w-4 h-4" />
            {starting ? 'Starting Agents...' : 'Run Discover Workflow'}
          </button>
        </div>

        {error && (
          <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-md">
            {error}
          </div>
        )}
      </form>

      {runId && <LiveRunStream runId={runId} runState={runState} onRefreshRun={refreshRun} />}

      {runState?.discoverResult && (
        <div className="space-y-6">
          <div className="space-y-3">
            <h2 className="text-base font-semibold text-slate-900">
              Ranked Surviving Ideas ({runState.discoverResult.survivors.length})
            </h2>
            <div className="grid grid-cols-1 gap-4">
              {runState.discoverResult.survivors.map((item) => (
                <div
                  key={item.ideaId}
                  className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-3">
                        <h3 className="text-base font-semibold text-slate-900">{item.title}</h3>
                        <VerdictBadge
                          verdict={item.verdict.verdict}
                          stability={item.verdict.stability}
                        />
                      </div>
                      <p className="text-sm text-slate-600">{item.summary}</p>
                    </div>
                    <div className="flex items-center gap-4 shrink-0">
                      <div className="text-right">
                        <div className="text-xl font-bold font-mono tabular-nums text-slate-900">
                          {item.verdict.score.toFixed(1)}
                        </div>
                        <div className="text-xs text-slate-500">
                          conf {Math.round(item.verdict.confidence * 100)}%
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSelectIdea(item.ideaId)}
                        className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        Verdict Card
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="border-t border-slate-100 pt-3 space-y-1.5">
                    <div className="text-xs font-medium text-slate-500">Debate Summary</div>
                    {item.debateLog.map((turn, idx) => (
                      <div key={idx} className="text-xs text-slate-600 flex gap-2">
                        <span className="font-mono text-slate-800 shrink-0">
                          R{turn.round} {turn.agent}:
                        </span>
                        <span>{turn.message}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {runState.discoverResult.droppedIdeas.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900">
                Eliminated in Skeptic / Critic Debate ({runState.discoverResult.droppedIdeas.length})
              </h2>
              {runState.discoverResult.droppedIdeas.map((d, idx) => (
                <div key={idx} className="text-xs border-t border-slate-100 pt-2.5 space-y-1">
                  <div className="font-semibold text-red-800">{d.title}</div>
                  <div className="text-slate-600">{d.dropReason}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
