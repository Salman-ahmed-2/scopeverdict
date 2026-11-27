import { getDb } from '../db/database';

export interface NicheGap {
  card_id: string;
  evidence_id: string;
  gap: string;
}

export interface NicheOverview {
  id: string;
  name: string;
  size: number;
  trend_slope: number;
  trend_label: 'rising' | 'flat' | 'saturated';
  gaps: NicheGap[];
  series: Array<{ month: string; launches: number; mentions: number }>;
}

export function analyzeNiches(filterNiche?: string): NicheOverview[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT id, name, size, trend_slope, trend_label, gaps_json FROM niches ORDER BY trend_slope DESC, size DESC')
    .all() as Array<{
    id: string;
    name: string;
    size: number;
    trend_slope: number;
    trend_label: 'rising' | 'flat' | 'saturated';
    gaps_json: string;
  }>;

  const statStmt = db.prepare(
    'SELECT month, launches, mentions FROM niche_stats WHERE niche_id = ? ORDER BY month ASC'
  );

  const normalizedFilter = filterNiche?.trim().toLowerCase();

  return rows
    .filter((r) => !normalizedFilter || normalizedFilter === 'all' || r.name.toLowerCase().includes(normalizedFilter))
    .map((r) => ({
      id: r.id,
      name: r.name,
      size: r.size,
      trend_slope: r.trend_slope,
      trend_label: r.trend_label,
      gaps: JSON.parse(r.gaps_json) as NicheGap[],
      series: statStmt.all(r.id) as Array<{ month: string; launches: number; mentions: number }>,
    }));
}
