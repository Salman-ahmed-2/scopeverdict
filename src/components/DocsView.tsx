import { useEffect, useState } from 'react';
import { apiRequest } from '../utils/apiClient';

interface DocsPayload {
  adrs: Array<{ id: string; content: string }>;
  implementationStatus: string;
  knownLimitations: string;
  aiUsageLog: string;
}

export function DocsView() {
  const [docs, setDocs] = useState<DocsPayload | null>(null);
  const [activeDoc, setActiveDoc] = useState<string>('ADR-001');

  useEffect(() => {
    void apiRequest<DocsPayload>('/api/docs/status').then(setDocs);
  }, []);

  if (!docs) {
    return <div className="p-8 text-sm text-slate-500">Loading project documentation...</div>;
  }

  const tabs = [
    ...docs.adrs.map((a) => ({ id: a.id, label: a.id, content: a.content })),
    { id: 'status', label: 'Implementation Status', content: docs.implementationStatus },
    { id: 'ai-log', label: 'AI Usage Log', content: docs.aiUsageLog },
    { id: 'limits', label: 'Known Limitations', content: docs.knownLimitations },
  ];

  const current = tabs.find((t) => t.id === activeDoc) || tabs[0];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Architecture Decisions &amp; Project Documentation
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Live view of ADRs, implementation status, AI usage log, and operational prerequisites from docs/.
        </p>
      </div>

      <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveDoc(t.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeDoc === t.id
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <pre className="whitespace-pre-wrap font-mono text-xs text-slate-800 leading-relaxed">
          {current.content}
        </pre>
      </div>
    </div>
  );
}
