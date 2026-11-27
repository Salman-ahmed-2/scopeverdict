import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowUpRight, FlaskConical, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../utils/apiClient';
import { LiveRunStream } from './LiveRunStream';
import { VerdictBadge } from './VerdictBadge';
import type { RunStatusResponse } from '../types/api';

interface ValidateViewProps {
  onSelectIdea: (ideaId: string) => void;
  onIdeasChanged: () => void;
}

export function ValidateView({ onSelectIdea, onIdeasChanged }: ValidateViewProps) {
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [problem, setProblem] = useState('');
  const [customer, setCustomer] = useState('Software developers and student teams');
  const [niche, setNiche] = useState('devtools');
  const [estimatedHours, setEstimatedHours] = useState(140);
  const [riskNotes, setRiskNotes] = useState('');
  const [deepSearch, setDeepSearch] = useState(false);

  const [runId, setRunId] = useState<string | null>(null);
  const [runState, setRunState] = useState<RunStatusResponse | null>(null);
  const [clarifyAnswer, setClarifyAnswer] = useState('');
  const [submitting, setSubmitting] = useState(false);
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
    if (
      runState?.status === 'completed' ||
      runState?.status === 'failed' ||
      runState?.status === 'awaiting_question' ||
      runState?.status === 'awaiting_approval'
    ) {
      return;
    }
    const timer = setInterval(() => {
      void refreshRun();
    }, 500);
    return () => clearInterval(timer);
  }, [runId, runState?.status, refreshRun]);

  function loadPreset(preset: 'go' | 'risk' | 'thin' | 'deep') {
    setError(null);
    if (preset === 'go') {
      setTitle('K8s Egress NetworkPolicy PR Verifier');
      setSummary('Validates Kubernetes NetworkPolicy YAML changes in pull requests and flags unintended external internet egress.');
      setProblem('Teams deploying multi-container Kubernetes apps accidentally expose internal pods to unrestricted internet egress.');
      setCustomer('Platform engineers and CS4032 student groups');
      setNiche('devtools');
      setEstimatedHours(130);
      setRiskNotes('Local YAML static analyzer; zero private data.');
      setDeepSearch(false);
    } else if (preset === 'risk') {
      setTitle('HIPAA Automated Medical Billing Copilot');
      setSummary('Automates clinic insurance claim coding and patient PHI extraction from scanned PDFs.');
      setProblem('Small dental clinics lose revenue to manual medical billing errors and claim denials.');
      setCustomer('Outpatient medical clinics');
      setNiche('healthtech');
      setEstimatedHours(240);
      setRiskNotes('Processes patient medical records under HIPAA.');
      setDeepSearch(false);
    } else if (preset === 'thin') {
      setTitle('Cryogenic Quantum Photonic Cryostat Controller');
      setSummary('Custom FPGA control loop for sub-Kelvin dilution refrigerator telemetry.');
      setProblem('Quantum hardware labs lack standardized web dashboards for cryostat calibration.');
      setCustomer('Quantum physics labs');
      setNiche('quantum-hardware');
      setEstimatedHours(140);
      setRiskNotes('Lab telemetry only.');
      setDeepSearch(false);
    } else {
      setTitle('CI Flake Replay Sandbox');
      setSummary('Replays flaky GitHub Actions and Jenkins test runs locally in deterministic isolated containers.');
      setProblem('Flaky integration tests stall pull requests and waste developer CI minutes.');
      setCustomer('Software engineering teams');
      setNiche('devtools');
      setEstimatedHours(145);
      setRiskNotes('');
      setDeepSearch(true);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setRunState(null);
    try {
      const res = await apiRequest<{ runId: string }>('/api/validate', {
        method: 'POST',
        body: JSON.stringify({
          title,
          summary,
          problem,
          customer,
          nicheTags: [niche],
          estimatedHours: Number(estimatedHours),
          riskNotes,
          deepSearch,
        }),
      });
      setRunId(res.runId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Validation failed to start');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAnswerQuestion(e: FormEvent) {
    e.preventDefault();
    if (!runId || !clarifyAnswer.trim()) return;
    await apiRequest(`/api/runs/${runId}/answer`, {
      method: 'POST',
      body: JSON.stringify({ answer: clarifyAnswer }),
    });
    setClarifyAnswer('');
    await refreshRun();
  }

  async function handleApprove(decision: 'approve' | 'decline') {
    if (!runId) return;
    await apiRequest(`/api/runs/${runId}/approve`, {
      method: 'POST',
      body: JSON.stringify({ decision }),
    });
    await refreshRun();
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Validate Your Idea</h1>
          <p className="text-sm text-slate-600 mt-1">
            Four parallel scorers (M9+M10) evaluate evidence from M6, followed by the deterministic Verdict Engine (M11).
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-slate-100">
          <span className="text-xs text-slate-500 mr-1">Test presets:</span>
          <button
            type="button"
            onClick={() => loadPreset('go')}
            className="px-2.5 py-1 text-xs font-medium bg-slate-50 border border-slate-200 rounded hover:bg-slate-100 whitespace-nowrap"
          >
            K8s Policy Verifier (GO)
          </button>
          <button
            type="button"
            onClick={() => loadPreset('risk')}
            className="px-2.5 py-1 text-xs font-medium bg-slate-50 border border-slate-200 rounded hover:bg-slate-100 whitespace-nowrap"
          >
            HIPAA Billing (NO-GO)
          </button>
          <button
            type="button"
            onClick={() => loadPreset('thin')}
            className="px-2.5 py-1 text-xs font-medium bg-slate-50 border border-slate-200 rounded hover:bg-slate-100 whitespace-nowrap"
          >
            Quantum Cryostat (Insufficient)
          </button>
          <button
            type="button"
            onClick={() => loadPreset('deep')}
            className="px-2.5 py-1 text-xs font-medium bg-slate-50 border border-slate-200 rounded hover:bg-slate-100 whitespace-nowrap"
          >
            Deep Search + Approval Gate
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="val-title" className="block text-xs font-medium text-slate-700 mb-1">
              Idea Title
            </label>
            <input
              id="val-title"
              type="text"
              required
              minLength={3}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Postgres EXPLAIN CI Gate"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="val-niche" className="block text-xs font-medium text-slate-700 mb-1">
                Primary Niche
              </label>
              <input
                id="val-niche"
                type="text"
                value={niche}
                onChange={(e) => setNiche(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label htmlFor="val-hours" className="block text-xs font-medium text-slate-700 mb-1">
                Est. Build Hours
              </label>
              <input
                id="val-hours"
                type="number"
                min={5}
                max={2000}
                value={estimatedHours}
                onChange={(e) => setEstimatedHours(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
              />
            </div>
          </div>
        </div>

        <div>
          <label htmlFor="val-summary" className="block text-xs font-medium text-slate-700 mb-1">
            One-Line Solution Summary
          </label>
          <input
            id="val-summary"
            type="text"
            required
            minLength={10}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="Describe what your project builds and how it works."
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
          />
        </div>

        <div>
          <label htmlFor="val-problem" className="block text-xs font-medium text-slate-700 mb-1">
            Target User Problem
          </label>
          <textarea
            id="val-problem"
            required
            minLength={10}
            rows={2}
            value={problem}
            onChange={(e) => setProblem(e.target.value)}
            placeholder="What recurring pain or workflow bottleneck does this address?"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="val-customer" className="block text-xs font-medium text-slate-700 mb-1">
              Target Customer
            </label>
            <input
              id="val-customer"
              type="text"
              value={customer}
              onChange={(e) => setCustomer(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label htmlFor="val-risk" className="block text-xs font-medium text-slate-700 mb-1">
              Risk / Compliance Notes (optional)
            </label>
            <input
              id="val-risk"
              type="text"
              value={riskNotes}
              onChange={(e) => setRiskNotes(e.target.value)}
              placeholder="Leave blank if unsure (triggers clarifying check)"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={deepSearch}
              onChange={(e) => setDeepSearch(e.target.checked)}
              className="rounded border-slate-300 text-blue-700"
            />
            Enable Deep Search (live M4+M5 scouts &amp; hosted LLM verification — triggers budget approval gate)
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 inline-flex items-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <FlaskConical className="w-4 h-4" />
            {submitting ? 'Submitting...' : 'Validate Idea'}
          </button>
        </div>

        {error && (
          <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-md">
            {error}
          </div>
        )}
      </form>

      {/* Clarifying Question Gate (U5) */}
      {runState?.status === 'awaiting_question' && runState.pendingQuestion && (
        <form
          onSubmit={handleAnswerQuestion}
          className="bg-amber-50 border border-amber-200 rounded-lg p-5 space-y-3"
        >
          <div className="text-sm font-semibold text-amber-950">Clarifying Question Needed</div>
          <p className="text-sm text-amber-900">{runState.pendingQuestion.prompt}</p>
          <p className="text-xs text-amber-700">{runState.pendingQuestion.reason}</p>
          <div className="flex gap-3">
            <input
              type="text"
              required
              value={clarifyAnswer}
              onChange={(e) => setClarifyAnswer(e.target.value)}
              placeholder="e.g. Public GitHub APIs only, no PII or paid GPUs."
              className="flex-1 px-3 py-2 text-sm bg-white border border-amber-300 rounded-md"
            />
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap"
            >
              Submit Answer
            </button>
          </div>
        </form>
      )}

      {/* Budget Approval Gate (U4) */}
      {runState?.status === 'awaiting_approval' && runState.pendingApproval && (
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-blue-950">
            <ShieldCheck className="w-4 h-4 text-blue-700" />
            Budget Approval Required (M12 Guardrail)
          </div>
          <p className="text-sm text-blue-900">{runState.pendingApproval.reason}</p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => handleApprove('approve')}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap"
            >
              Approve Deep Search (${runState.pendingApproval.estimatedCostUsd.toFixed(2)})
            </button>
            <button
              type="button"
              onClick={() => handleApprove('decline')}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              Decline &amp; Use Local KB Only
            </button>
          </div>
        </div>
      )}

      {runId && <LiveRunStream runId={runId} runState={runState} onRefreshRun={refreshRun} />}

      {runState?.validateResult && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs text-slate-500">Validation Complete</div>
            <div className="flex items-center gap-3">
              <VerdictBadge
                verdict={runState.validateResult.verdict.verdict}
                stability={runState.validateResult.verdict.stability}
                size="lg"
              />
              <span className="font-mono font-bold text-lg text-slate-900 tabular-nums">
                {runState.validateResult.verdict.score.toFixed(1)} / 100
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onSelectIdea(runState.validateResult!.ideaId)}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            Inspect Full Verdict Card
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
