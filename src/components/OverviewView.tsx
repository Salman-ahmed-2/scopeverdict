import { ArrowUpRight, Compass, FlaskConical } from 'lucide-react';
import { VerdictBadge } from './VerdictBadge';
import type { IdeaListItem, StudentProfile } from '../types/api';

interface OverviewViewProps {
  profile: StudentProfile;
  ideas: IdeaListItem[];
  kbCards: number;
  cacheHitRate: number;
  runsTotal: number;
  onNavigate: (tab: string) => void;
  onSelectIdea: (ideaId: string) => void;
}

export function OverviewView({
  profile,
  ideas,
  kbCards,
  cacheHitRate,
  runsTotal,
  onNavigate,
  onSelectIdea,
}: OverviewViewProps) {
  const capacityHours = profile.hours_per_week * profile.weeks_available * profile.team_size;
  const goCount = ideas.filter((i) => i.verdict.verdict === 'GO').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Workspace Overview</h1>
          <p className="text-sm text-slate-600 mt-1">
            Profile: {profile.goal.replace('_', ' ')} · {capacityHours}h total team capacity · {profile.skills.join(', ')}
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('discover')}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Compass className="w-3.5 h-3.5" />
            Discover Ideas
          </button>
          <button
            type="button"
            onClick={() => onNavigate('validate')}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <FlaskConical className="w-3.5 h-3.5" />
            Validate Idea
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Evaluated Ideas</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {ideas.length}
          </div>
          <div className="text-xs text-slate-500 mt-1">{goCount} GO verdict(s)</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Knowledge Base Cards</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {kbCards.toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 mt-1">HN · GitHub · YC · PH</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Agent Runs Logged</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {runsTotal}
          </div>
          <div className="text-xs text-slate-500 mt-1">SQL-backed traces</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Cache Hit Rate</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {Math.round(cacheHitRate * 100)}%
          </div>
          <div className="text-xs text-slate-500 mt-1">Keyed by profile &amp; rubric</div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Recent Evaluated Ideas</h2>
          <button
            type="button"
            onClick={() => onNavigate('compare')}
            className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
          >
            Compare All
          </button>
        </div>

        {ideas.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-sm text-slate-600">No ideas evaluated yet.</p>
            <button
              type="button"
              onClick={() => onNavigate('validate')}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
            >
              Submit First Idea
            </button>
          </div>
        ) : (
          <>
            <div className="sm:hidden divide-y divide-slate-100">
              {ideas.map((item) => (
                <div key={item.idea_id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium text-sm text-slate-900">{item.title}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        v{item.latest_version} · {item.source} · {item.idea_data.estimatedHours}h est.
                      </div>
                    </div>
                    <div className="font-mono tabular-nums font-semibold text-sm text-slate-900 shrink-0">
                      {item.verdict.score.toFixed(1)}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <VerdictBadge
                      verdict={item.verdict.verdict}
                      stability={item.verdict.stability}
                    />
                    <button
                      type="button"
                      onClick={() => onSelectIdea(item.idea_id)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap"
                    >
                      Open Card
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50">
                    <th className="py-2.5 px-5">Project Idea</th>
                    <th className="py-2.5 px-4">Verdict</th>
                    <th className="py-2.5 px-4 text-right">Score</th>
                    <th className="py-2.5 px-4 text-right hidden md:table-cell">Confidence</th>
                    <th className="py-2.5 px-4 hidden lg:table-cell">Weakest</th>
                    <th className="py-2.5 px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {ideas.map((item) => (
                    <tr key={item.idea_id} className="hover:bg-slate-50">
                      <td className="py-3 px-5">
                        <div className="font-medium text-slate-900">{item.title}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          v{item.latest_version} · {item.source} · {item.idea_data.estimatedHours}h est.
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <VerdictBadge
                          verdict={item.verdict.verdict}
                          stability={item.verdict.stability}
                        />
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                        {item.verdict.score.toFixed(1)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 hidden md:table-cell">
                        {Math.round(item.verdict.confidence * 100)}%
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 font-mono hidden lg:table-cell">
                        {item.verdict.weakest_dimension}
                      </td>
                      <td className="py-3 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => onSelectIdea(item.idea_id)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap"
                        >
                          Open Card
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
