import { useEffect, useState, type FormEvent } from 'react';
import { ExternalLink, RefreshCw, Search } from 'lucide-react';
import { apiRequest } from '../utils/apiClient';
import type { EvidenceItem, NicheOverview } from '../types/api';

interface KbStats {
  totalCards: number;
  totalChunks: number;
  bySource: Array<{ source: string; count: number }>;
  byNiche: Array<{ niche: string; count: number }>;
  freshness: { recent90d: number; older: number };
}

export function KnowledgeBaseView() {
  const [query, setQuery] = useState('postgres query profiler slow sql');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [nicheFilter, setNicheFilter] = useState('all');
  const [results, setResults] = useState<EvidenceItem[]>([]);
  const [cached, setCached] = useState(false);
  const [stats, setStats] = useState<KbStats | null>(null);
  const [niches, setNiches] = useState<NicheOverview[]>([]);
  const [searching, setSearching] = useState(false);

  // Scout controls
  const [scoutSource, setScoutSource] = useState<
    'hackernews' | 'github' | 'stackoverflow' | 'ycombinator'
  >('hackernews');
  const [scoutQuery, setScoutQuery] = useState('kubernetes finops');
  const [scoutStatus, setScoutStatus] = useState<string | null>(null);
  const [scouting, setScouting] = useState(false);

  async function loadMetadata() {
    const [s, n] = await Promise.all([
      apiRequest<KbStats>('/api/kb/stats'),
      apiRequest<{ niches: NicheOverview[] }>('/api/kb/niches'),
    ]);
    setStats(s);
    setNiches(n.niches);
  }

  async function executeSearch(q = query, src = sourceFilter, nic = nicheFilter) {
    setSearching(true);
    try {
      const res = await apiRequest<{ items: EvidenceItem[]; cached: boolean }>('/api/kb/search', {
        method: 'POST',
        body: JSON.stringify({ query: q, source: src, niche: nic, limit: 10 }),
      });
      setResults(res.items);
      setCached(res.cached);
    } finally {
      setSearching(false);
    }
  }

  useEffect(() => {
    void loadMetadata();
    void executeSearch();
  }, []);

  async function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    await executeSearch();
  }

  async function handleRunScout(e: FormEvent) {
    e.preventDefault();
    setScouting(true);
    setScoutStatus(null);
    try {
      const res = await apiRequest<{
        liveFetched: boolean;
        cards: unknown[];
        ingested: { added: number; dropped: number };
        warnings: string[];
      }>('/api/scouts/run', {
        method: 'POST',
        body: JSON.stringify({ source: scoutSource, query: scoutQuery }),
      });
      setScoutStatus(
        `Scout (${scoutSource}) finished via M5 Tool Layer: live=${res.liveFetched}, added=${res.ingested.added}, deduped=${res.ingested.dropped}. ${res.warnings[0] || ''}`
      );
      await loadMetadata();
    } catch (err) {
      setScoutStatus(err instanceof Error ? err.message : 'Scout run failed');
    } finally {
      setScouting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Knowledge Base &amp; Niche Map (M4–M7)
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Hybrid BM25 + vector cosine search with Reciprocal Rank Fusion reranking across {stats?.totalCards.toLocaleString() || '1,560+'} deduplicated cards.
        </p>
        <p className="text-xs text-amber-800 mt-2">
          The offline corpus includes seed fixtures; verify sources independently before relying on evidence for a decision.
        </p>
      </div>

      {stats && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">Total Idea Cards</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {stats.totalCards.toLocaleString()}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">Indexed Chunks</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {stats.totalChunks.toLocaleString()}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">Active Sources</div>
            <div className="text-xs font-mono text-slate-800 mt-2">
              {stats.bySource.map((s) => `${s.source}:${s.count}`).join(' · ')}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-4">
            <div className="text-xs text-slate-500">Freshness (90d)</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {stats.freshness.recent90d}
            </div>
          </div>
        </div>
      )}

      {/* Hybrid RAG Search Bar */}
      <form
        onSubmit={handleSearchSubmit}
        className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
      >
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <input
            type="text"
            aria-label="Search evidence cards"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search complaints, competitors, or niche pain..."
            className="md:col-span-2 px-3 py-2 text-sm border border-slate-300 rounded-md"
          />
          <select
            aria-label="Filter by source"
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
          >
            <option value="all">All Sources</option>
            <option value="hackernews">Hacker News</option>
            <option value="github">GitHub</option>
            <option value="stackoverflow">Stack Overflow</option>
            <option value="ycombinator">Y Combinator</option>
            <option value="producthunt">Product Hunt</option>
          </select>
          <select
            aria-label="Filter by niche"
            value={nicheFilter}
            onChange={(e) => setNicheFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
          >
            <option value="all">All Niches</option>
            {niches.map((n) => (
              <option key={n.id} value={n.name}>
                {n.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="text-xs text-slate-500 font-mono">
            {results.length} evidence items returned {cached ? '· cache hit' : '· live hybrid index'}
          </span>
          <button
            type="submit"
            disabled={searching}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Search className="w-3.5 h-3.5" />
            {searching ? 'Searching...' : 'Hybrid Search'}
          </button>
        </div>

        <div className="divide-y divide-slate-100 border-t border-slate-200 pt-2">
          {results.map((ev) => (
            <div key={ev.evidence_id} className="py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-slate-900">{ev.card_name}</span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span className="font-mono text-slate-500">{ev.evidence_id}</span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span className="text-slate-600">{ev.source}</span>
                  <span aria-hidden="true" className="text-slate-300">·</span>
                  <span className="text-slate-600">{ev.niche}</span>
                </div>
                <p className="text-xs text-slate-700">{ev.quote}</p>
              </div>
              <a
                href={ev.url}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-medium text-blue-700 hover:underline inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
              >
                Source <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          ))}
        </div>
      </form>

      {/* M7 Niche & Trend Analyst */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">Niche &amp; Trend Clusters (M7)</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500 bg-slate-50">
                <th className="py-2.5 px-5">Niche</th>
                <th className="py-2.5 px-4">Trend</th>
                <th className="py-2.5 px-4 text-right">Cards</th>
                <th className="py-2.5 px-4 text-right">Slope</th>
                <th className="py-2.5 px-5">Cited Gap Sample</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {niches.map((n) => (
                <tr key={n.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-5 font-medium text-slate-900">{n.name}</td>
                  <td className="py-2.5 px-4">
                    <span
                      className={`font-mono text-xs px-2 py-0.5 rounded border ${
                        n.trend_label === 'rising'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : n.trend_label === 'saturated'
                            ? 'bg-red-50 text-red-800 border-red-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      {n.trend_label.toUpperCase()}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{n.size}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {n.trend_slope > 0 ? `+${n.trend_slope}` : n.trend_slope}
                  </td>
                  <td className="py-2.5 px-5 text-xs text-slate-600 max-w-md truncate">
                    {n.gaps[0]?.gap || '-'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* M4 + M5 On-Demand Scout */}
      <form
        onSubmit={handleRunScout}
        className="bg-white border border-slate-200 rounded-lg p-5 space-y-3"
      >
        <h2 className="text-sm font-semibold text-slate-900">
          On-Demand Scout Ingestion (M4 via M5 Controlled Egress)
        </h2>
        <div className="flex flex-col sm:flex-row gap-3">
          <select
            aria-label="Scout source"
            value={scoutSource}
            onChange={(e) =>
              setScoutSource(
                e.target.value as 'hackernews' | 'github' | 'stackoverflow' | 'ycombinator'
              )
            }
            className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
          >
            <option value="hackernews">Hacker News API</option>
            <option value="github">GitHub REST API</option>
            <option value="stackoverflow">Stack Exchange API (Stack Overflow)</option>
            <option value="ycombinator">YC Snapshot</option>
          </select>
          <input
            type="text"
            aria-label="Scout topic query"
            value={scoutQuery}
            onChange={(e) => setScoutQuery(e.target.value)}
            className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-md"
          />
          <button
            type="submit"
            disabled={scouting}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {scouting ? 'Fetching via M5...' : 'Run Scout & Ingest'}
          </button>
        </div>
        {scoutStatus && <p className="text-xs text-slate-700 font-mono">{scoutStatus}</p>}
      </form>
    </div>
  );
}
