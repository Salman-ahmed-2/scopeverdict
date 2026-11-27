import { useEffect, useState, type FormEvent } from 'react';
import { ExternalLink, GitBranch, ShieldAlert, Sparkles } from 'lucide-react';
import { apiRequest, DIMENSION_LABELS } from '../utils/apiClient';
import { VerdictBadge } from './VerdictBadge';
import type {
  DimensionName,
  EvidenceItem,
  StoredIdeaData,
  VerdictResult,
} from '../types/api';

interface IdeaVersionEntry {
  version: number;
  created_at: string;
  idea_data: StoredIdeaData;
  verdict: VerdictResult;
}

interface VerdictCardViewProps {
  ideaId: string;
  onIdeasChanged: () => void;
  onBack: () => void;
}

export function VerdictCardView({ ideaId, onIdeasChanged, onBack }: VerdictCardViewProps) {
  const [ideaMeta, setIdeaMeta] = useState<{ id: string; title: string; source: string } | null>(null);
  const [versions, setVersions] = useState<IdeaVersionEntry[]>([]);
  const [selectedVersion, setSelectedVersion] = useState<number>(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Challenge form state
  const [challengeDim, setChallengeDim] = useState<DimensionName>('competition');
  const [objectionText, setObjectionText] = useState('');
  const [challengeStatus, setChallengeStatus] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  async function loadVersions() {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<{
        idea: { id: string; title: string; source: string };
        versions: IdeaVersionEntry[];
      }>(`/api/ideas/${ideaId}/versions`);
      setIdeaMeta(data.idea);
      setVersions(data.versions);
      if (data.versions.length > 0) {
        setSelectedVersion(data.versions[0].version);
        setChallengeDim(data.versions[0].verdict.weakest_dimension);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load verdict card');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadVersions();
  }, [ideaId]);

  const activeEntry =
    versions.find((v) => v.version === selectedVersion) || versions[0] || null;

  async function handleChallenge(e: FormEvent) {
    e.preventDefault();
    if (!activeEntry) return;
    setBusyAction(true);
    setChallengeStatus(null);
    try {
      const evIds = activeEntry.verdict.scores.find((s) => s.dimension === challengeDim)?.evidence_ids || [];
      const res = await apiRequest<{
        challenge: { accepted: boolean; defenseOrPenaltyNote: string };
        version: number;
      }>(`/api/ideas/${ideaId}/challenge`, {
        method: 'POST',
        body: JSON.stringify({
          dimension: challengeDim,
          objection: objectionText.trim() || undefined,
          evidenceIds: evIds,
        }),
      });
      setChallengeStatus(res.challenge.defenseOrPenaltyNote);
      setObjectionText('');
      await loadVersions();
      onIdeasChanged();
    } catch (err) {
      setChallengeStatus(err instanceof Error ? err.message : 'Challenge failed');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleApplyWhatIf(
    dimension: DimensionName | 'hours',
    delta: number,
    changeLabel: string
  ) {
    setBusyAction(true);
    setChallengeStatus(null);
    try {
      const res = await apiRequest<{ version: number }>(`/api/ideas/${ideaId}/whatif`, {
        method: 'POST',
        body: JSON.stringify({ dimension, delta, changeLabel }),
      });
      setChallengeStatus(`Created Version ${res.version} via deterministic M11 What-If computation.`);
      await loadVersions();
      onIdeasChanged();
    } catch (err) {
      setChallengeStatus(err instanceof Error ? err.message : 'What-If update failed');
    } finally {
      setBusyAction(false);
    }
  }

  if (loading) {
    return <div className="p-8 text-sm text-slate-500">Loading verdict card...</div>;
  }

  if (error || !activeEntry || !ideaMeta) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
        <p className="text-sm text-red-700">{error || 'Verdict card not found.'}</p>
        <button
          type="button"
          onClick={onBack}
          className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-md"
        >
          Back to Overview
        </button>
      </div>
    );
  }

  const { verdict, idea_data } = activeEntry;
  const evidenceMap = new Map<string, EvidenceItem>(
    (idea_data.evidenceItems || []).map((e) => [e.evidence_id, e])
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-3 text-xs text-slate-500">
            <button
              type="button"
              onClick={onBack}
              className="text-blue-700 hover:underline font-medium"
            >
              All Ideas
            </button>
            <span aria-hidden="true">/</span>
            <span className="font-mono">{ideaMeta.id}</span>
            <span aria-hidden="true">·</span>
            <span>{idea_data.estimatedHours}h estimated</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{ideaMeta.title}</h1>
          <p className="text-sm text-slate-600 max-w-3xl">{idea_data.summary}</p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md shrink-0 self-start">
          {versions.map((v) => (
            <button
              key={v.version}
              type="button"
              onClick={() => setSelectedVersion(v.version)}
              className={`px-3 py-1.5 text-xs font-mono font-medium rounded transition-colors whitespace-nowrap ${
                selectedVersion === v.version
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              v{v.version}
            </button>
          ))}
        </div>
      </div>

      {/* Verdict Summary Header */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 grid grid-cols-1 md:grid-cols-4 gap-6 items-center">
        <div className="md:col-span-2 space-y-2">
          <div className="text-xs font-medium text-slate-500">Deterministic M11 Verdict</div>
          <VerdictBadge verdict={verdict.verdict} stability={verdict.stability} size="lg" />
          <p className="text-xs text-slate-500 font-mono">
            Engine {verdict.versions.engine} · Rubrics {verdict.versions.rubrics} · Weights {verdict.versions.profile_weights}
          </p>
        </div>
        <div>
          <div className="text-xs text-slate-500">Weighted Score</div>
          <div className="text-3xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {verdict.score.toFixed(1)}
            <span className="text-sm font-normal text-slate-400"> / 100</span>
          </div>
          <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
            T_go {verdict.thresholds.T_go} · T_no {verdict.thresholds.T_no} · Floor {verdict.thresholds.floor}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500">Evidence Confidence</div>
          <div className="text-3xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {Math.round(verdict.confidence * 100)}%
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Weakest: <span className="font-mono text-slate-800">{verdict.weakest_dimension}</span>
          </div>
        </div>
      </div>

      {/* Insufficient Evidence Abstention Explanation (U10) */}
      {verdict.verdict === 'INSUFFICIENT_EVIDENCE' && (
        <div className="bg-slate-100 border border-slate-300 rounded-lg p-5 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <ShieldAlert className="w-4 h-4 text-slate-700" />
            Abstained Instead of Guessing (Insufficient Evidence)
          </div>
          <p className="text-sm text-slate-700">
            {verdict.gates.evidence === 'fail'
              ? verdict.gate_reasons.evidence
              : `Overall evidence confidence (${Math.round(verdict.confidence * 100)}%) is below the 50% reliability threshold.`}
          </p>
          <p className="text-xs text-slate-600">
            To unlock a full GO/PIVOT/NO-GO verdict, ingest additional sources via Knowledge Base Scouts or re-validate with Deep Search enabled.
          </p>
        </div>
      )}

      {/* Hard Gates Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Hard Gates (Evaluated Before Score)</h2>
          <span className="text-xs text-slate-500">Any failed gate overrides weighted total</span>
        </div>
        <div className="divide-y divide-slate-100">
          {(['evidence', 'feasibility', 'risk', 'duplicate'] as const).map((gateKey) => {
            const passed = verdict.gates[gateKey] === 'pass';
            return (
              <div
                key={gateKey}
                className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`font-mono text-xs font-semibold px-2 py-0.5 rounded border ${
                      passed
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-red-50 text-red-800 border-red-200'
                    }`}
                  >
                    {passed ? 'PASS' : 'FAIL'}
                  </span>
                  <span className="font-medium capitalize text-slate-900">{gateKey} Gate</span>
                </div>
                <span className="text-xs text-slate-600">{verdict.gate_reasons[gateKey]}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Six Dimension Scores + Evidence Links */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Six Dimension Scores &amp; Citations</h2>
          <span className="text-xs text-slate-500">0–5 scale · higher is better for student</span>
        </div>
        <div className="divide-y divide-slate-100">
          {verdict.scores.map((ds) => {
            const weight = verdict.weights[ds.dimension];
            const pct = (ds.score / 5) * 100;
            return (
              <div key={ds.dimension} className="p-5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-semibold text-slate-900">
                      {DIMENSION_LABELS[ds.dimension] || ds.dimension}
                    </span>
                    <span className="text-xs font-mono text-slate-500">
                      weight {weight}% · conf {Math.round(ds.confidence * 100)}% · {ds.rubric_version} · {ds.model}
                    </span>
                  </div>
                  <div className="font-mono tabular-nums text-base font-bold text-slate-900">
                    {ds.score.toFixed(1)} <span className="text-xs font-normal text-slate-400">/ 5.0</span>
                  </div>
                </div>

                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      ds.score >= 3.5
                        ? 'bg-emerald-600'
                        : ds.score >= 2.0
                          ? 'bg-amber-500'
                          : 'bg-red-600'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <p className="text-xs text-slate-700 leading-relaxed">{ds.reason}</p>

                {ds.evidence_ids.length > 0 && (
                  <div className="pt-1 flex flex-wrap gap-3">
                    {ds.evidence_ids.map((eid) => {
                      const ev = evidenceMap.get(eid);
                      return (
                        <div
                          key={eid}
                          className="text-xs bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5 max-w-md"
                        >
                          <div className="flex items-center gap-2 font-mono text-slate-700">
                            <span>{eid}</span>
                            {ev && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{ev.source}</span>
                                <a
                                  href={ev.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-0.5 text-blue-700 hover:underline"
                                >
                                  Source <ExternalLink className="w-3 h-3" />
                                </a>
                              </>
                            )}
                          </div>
                          {ev && <p className="text-slate-600 mt-0.5 line-clamp-2">{ev.quote}</p>}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* What-If (U7), Sensitivity, and Challenge (U8) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* What Would Make This GO + Sensitivity */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-700" />
              What Would Make This GO? (Engine M11)
            </h2>
            <p className="text-xs text-slate-500">
              Sensitivity check ran {verdict.sensitivity.runs} perturbations ({verdict.sensitivity.flipped} flipped).
            </p>
          </div>

          {verdict.sensitivity.details.length > 0 && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-md space-y-1">
              <div className="text-xs font-semibold text-amber-900">Borderline Sensitivity Triggers</div>
              {verdict.sensitivity.details.slice(0, 3).map((d, idx) => (
                <p key={idx} className="text-xs text-amber-800">{d}</p>
              ))}
            </div>
          )}

          {verdict.what_would_make_go.length === 0 ? (
            <p className="text-xs text-slate-600">
              {verdict.verdict === 'GO' && verdict.stability === 'STABLE'
                ? 'This verdict is already a STABLE GO across all sensitivity perturbations.'
                : 'Resolve failed Evidence or Risk hard gates first before score optimization applies.'}
            </p>
          ) : (
            <div className="space-y-3">
              {verdict.what_would_make_go.map((w, idx) => (
                <div
                  key={idx}
                  className="p-3 border border-slate-200 rounded-md flex items-center justify-between gap-3"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-xs font-medium text-slate-900">{w.change}</div>
                    <div className="text-xs font-mono text-slate-500">
                      Projected: {w.new_score.toFixed(1)} · {w.new_verdict} ({w.new_stability})
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => handleApplyWhatIf(w.dimension, w.delta, w.change)}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded hover:bg-blue-800 whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    Apply (v{verdict.version + 1})
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Challenge Claim -> Critic Verification (U8) */}
        <form
          onSubmit={handleChallenge}
          className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
        >
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-slate-700" />
              Challenge a Claim (Skeptic &amp; Critic M12)
            </h2>
            <p className="text-xs text-slate-500">
              Critic re-checks your objection against retrieved evidence. Accepted objections reduce the dimension score by 0.5 and confidence by 0.1.
            </p>
          </div>

          <div>
            <label htmlFor="challenge-dim" className="block text-xs font-medium text-slate-700 mb-1">
              Target Dimension
            </label>
            <select
              id="challenge-dim"
              value={challengeDim}
              onChange={(e) => setChallengeDim(e.target.value as DimensionName)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
            >
              {verdict.scores.map((s) => (
                <option key={s.dimension} value={s.dimension}>
                  {DIMENSION_LABELS[s.dimension]} ({s.score.toFixed(1)})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="challenge-obj" className="block text-xs font-medium text-slate-700 mb-1">
              Objection / Counter-Claim
            </label>
            <textarea
              id="challenge-obj"
              rows={3}
              value={objectionText}
              onChange={(e) => setObjectionText(e.target.value)}
              placeholder="e.g., Existing SQL tools already cover query explain plans and developers face high switching friction."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>

          {challengeStatus && (
            <div className="p-3 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-800">
              {challengeStatus}
            </div>
          )}

          <button
            type="submit"
            disabled={busyAction}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap disabled:opacity-50"
          >
            {busyAction ? 'Re-evaluating...' : 'Challenge Dimension'}
          </button>
        </form>
      </div>
    </div>
  );
}
