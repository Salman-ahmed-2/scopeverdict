import { useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { DIMENSION_LABELS } from '../utils/apiClient';
import { VerdictBadge } from './VerdictBadge';
import type { DimensionName, IdeaListItem } from '../types/api';

interface CompareViewProps {
  ideas: IdeaListItem[];
  onSelectIdea: (ideaId: string) => void;
}

const DIMENSIONS: DimensionName[] = [
  'demand_pain',
  'competition',
  'differentiation',
  'feasibility',
  'risk',
  'learning',
];

export function CompareView({ ideas, onSelectIdea }: CompareViewProps) {
  const [leftId, setLeftId] = useState<string>(ideas[0]?.idea_id || '');
  const [rightId, setRightId] = useState<string>(ideas[1]?.idea_id || ideas[0]?.idea_id || '');

  const left = ideas.find((i) => i.idea_id === leftId) || ideas[0];
  const right = ideas.find((i) => i.idea_id === rightId) || ideas[1] || ideas[0];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Ideas History &amp; Comparison</h1>
        <p className="text-sm text-slate-600 mt-1">
          Compare any two evaluated ideas side by side across all six dimensions and hard gates.
        </p>
      </div>

      {ideas.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-sm text-slate-600">
          Run Discover or Validate to populate your idea history.
        </div>
      ) : (
        <>
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="cmp-left" className="block text-xs font-medium text-slate-700 mb-1">
                  Idea A
                </label>
                <select
                  id="cmp-left"
                  value={left?.idea_id || ''}
                  onChange={(e) => setLeftId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {ideas.map((i) => (
                    <option key={i.idea_id} value={i.idea_id}>
                      {i.title} (v{i.latest_version} · {i.verdict.score.toFixed(1)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="cmp-right" className="block text-xs font-medium text-slate-700 mb-1">
                  Idea B
                </label>
                <select
                  id="cmp-right"
                  value={right?.idea_id || ''}
                  onChange={(e) => setRightId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {ideas.map((i) => (
                    <option key={i.idea_id} value={i.idea_id}>
                      {i.title} (v{i.latest_version} · {i.verdict.score.toFixed(1)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {left && right && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-500 bg-slate-50">
                      <th className="py-2.5 px-4">Metric / Dimension</th>
                      <th className="py-2.5 px-4">{left.title}</th>
                      <th className="py-2.5 px-4">{right.title}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    <tr>
                      <td className="py-3 px-4 font-medium text-slate-700">Verdict &amp; Stability</td>
                      <td className="py-3 px-4">
                        <VerdictBadge verdict={left.verdict.verdict} stability={left.verdict.stability} />
                      </td>
                      <td className="py-3 px-4">
                        <VerdictBadge verdict={right.verdict.verdict} stability={right.verdict.stability} />
                      </td>
                    </tr>
                    <tr>
                      <td className="py-3 px-4 font-medium text-slate-700">Weighted Score</td>
                      <td className="py-3 px-4 font-mono tabular-nums font-semibold">
                        {left.verdict.score.toFixed(1)}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums font-semibold">
                        {right.verdict.score.toFixed(1)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-3 px-4 font-medium text-slate-700">Confidence</td>
                      <td className="py-3 px-4 font-mono tabular-nums">
                        {Math.round(left.verdict.confidence * 100)}%
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums">
                        {Math.round(right.verdict.confidence * 100)}%
                      </td>
                    </tr>
                    {DIMENSIONS.map((dim) => {
                      const ls = left.verdict.scores.find((s) => s.dimension === dim);
                      const rs = right.verdict.scores.find((s) => s.dimension === dim);
                      return (
                        <tr key={dim}>
                          <td className="py-2.5 px-4 text-slate-700">{DIMENSION_LABELS[dim]}</td>
                          <td className="py-2.5 px-4 font-mono tabular-nums">
                            {ls ? ls.score.toFixed(1) : '-'}
                          </td>
                          <td className="py-2.5 px-4 font-mono tabular-nums">
                            {rs ? rs.score.toFixed(1) : '-'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">Full Idea Archive</h2>
            </div>
            <div className="divide-y divide-slate-100">
              {ideas.map((item) => (
                <div
                  key={item.idea_id}
                  className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-3">
                      <span className="font-medium text-sm text-slate-900 truncate">
                        {item.title}
                      </span>
                      <VerdictBadge
                        verdict={item.verdict.verdict}
                        stability={item.verdict.stability}
                      />
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      v{item.latest_version} · Score {item.verdict.score.toFixed(1)} · {item.idea_data.estimatedHours}h · {item.source}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectIdea(item.idea_id)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
                  >
                    Inspect <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
