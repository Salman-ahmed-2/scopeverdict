import type { StabilityType, VerdictType } from '../types/api';

interface VerdictBadgeProps {
  verdict: VerdictType;
  stability?: StabilityType;
  size?: 'sm' | 'lg';
}

const VERDICT_STYLES: Record<VerdictType, { label: string; classes: string }> = {
  GO: {
    label: 'GO',
    classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  PIVOT: {
    label: 'PIVOT',
    classes: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  'NO-GO': {
    label: 'NO-GO',
    classes: 'bg-red-50 text-red-800 border-red-200',
  },
  INSUFFICIENT_EVIDENCE: {
    label: 'INSUFFICIENT EVIDENCE',
    classes: 'bg-slate-100 text-slate-700 border-slate-300',
  },
};

export function VerdictBadge({ verdict, stability, size = 'sm' }: VerdictBadgeProps) {
  const style = VERDICT_STYLES[verdict];
  const pad = size === 'lg' ? 'px-3 py-1 text-xs' : 'px-2 py-0.5 text-xs';

  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap shrink-0">
      <span className={`font-mono font-semibold border rounded ${pad} ${style.classes}`}>
        {style.label}
      </span>
      {stability && (
        <span
          className={`font-mono text-xs ${
            stability === 'BORDERLINE' ? 'text-amber-700' : 'text-slate-500'
          }`}
        >
          {stability}
        </span>
      )}
    </span>
  );
}
