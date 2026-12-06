import crypto from 'node:crypto';
import { getDb } from '../db/database';
import { getSharedCache, invalidateSharedCachePrefix, setSharedCache } from '../cache/sharedCache';
import type { EvidenceItem } from '../schemas/contracts';

const VECTOR_DIM = 64;

const SYNONYM_GROUPS: Record<string, string[]> = {
  k8s: ['kubernetes', 'kubecost', 'finops', 'cluster', 'pod', 'container', 'helm'],
  sql: ['postgres', 'postgresql', 'database', 'query', 'explain', 'index', 'slow'],
  edu: ['student', 'exam', 'flashcard', 'spaced', 'anki', 'university', 'timetable', 'grading', 'lab'],
  ci: ['github', 'pull', 'request', 'flaky', 'pipeline', 'test', 'review', 'docker'],
  rag: ['llm', 'citation', 'pdf', 'document', 'retrieval', 'embedding', 'local'],
  sec: ['prompt', 'injection', 'firewall', 'guardrail', 'sbom', 'license', 'vulnerability'],
  fin: ['invoice', 'bookkeeping', 'reconciliation', 'freelance', 'billing', 'expense'],
  health: ['clinic', 'clinical', 'appointment', 'reminder', 'sms', 'patient'],
  climate: ['carbon', 'emissions', 'scope', 'supply', 'sustainability'],
  design: ['accessibility', 'wcag', 'contrast', 'browser', 'ui'],
  legal: ['lease', 'clause', 'contract', 'compliance'],
  prod: ['async', 'standup', 'bookmark', 'knowledge', 'graph', 'synthetic'],
};

const TOKEN_TO_BUCKET = new Map<string, string>();
for (const [group, words] of Object.entries(SYNONYM_GROUPS)) {
  for (const w of words) {
    TOKEN_TO_BUCKET.set(w, group);
  }
}

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1);
}

export function embedText(text: string): number[] {
  const vec = new Array<number>(VECTOR_DIM).fill(0);
  const tokens = tokenize(text);
  for (const tok of tokens) {
    const h1 = crypto.createHash('md5').update(tok).digest();
    const idx1 = h1[0] % VECTOR_DIM;
    const sign1 = h1[1] % 2 === 0 ? 1 : -1;
    vec[idx1] += sign1 * 1.0;

    // Semantic cluster projection
    const bucket = TOKEN_TO_BUCKET.get(tok);
    if (bucket) {
      const h2 = crypto.createHash('md5').update(`grp:${bucket}`).digest();
      const idx2 = h2[0] % VECTOR_DIM;
      vec[idx2] += 1.8;
    }

    // Character trigram fallback for partial matches
    if (tok.length >= 4) {
      const tri = tok.slice(0, 4);
      const h3 = crypto.createHash('md5').update(`tri:${tri}`).digest();
      vec[h3[0] % VECTOR_DIM] += 0.4;
    }
  }

  let norm = 0;
  for (let i = 0; i < VECTOR_DIM; i += 1) {
    norm += vec[i] * vec[i];
  }
  norm = Math.sqrt(norm) || 1;
  return vec.map((v) => Math.round((v / norm) * 10000) / 10000);
}

function cosineSim(a: number[], b: number[]): number {
  let dot = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    dot += a[i] * b[i];
  }
  return dot;
}

interface IndexedChunk {
  chunk_id: string;
  card_id: string;
  card_name: string;
  niche: string;
  source: string;
  url: string;
  date: string;
  content: string;
  tokens: Set<string>;
  embedding: number[];
}

let memoryIndex: IndexedChunk[] | null = null;

export async function invalidateKbIndex(): Promise<void> {
  memoryIndex = null;
  await invalidateSharedCachePrefix('retrieval:');
}

async function getIndex(): Promise<IndexedChunk[]> {
  if (memoryIndex) return memoryIndex;
  const db = getDb();
  const rows = (
    await db.query<{
      chunk_id: string;
      card_id: string;
      content: string;
      embedding_json: string;
      date: string;
      card_name: string;
      niche: string;
      source: string;
      url: string;
    }>(
      `SELECT c.chunk_id, c.card_id, c.content, c.embedding_json, c.date,
              cards.name AS card_name, cards.niche, cards.source, cards.url
       FROM chunks c
       JOIN cards ON cards.id = c.card_id`
    )
  ).rows;

  memoryIndex = rows.map((r) => ({
    chunk_id: r.chunk_id,
    card_id: r.card_id,
    card_name: r.card_name,
    niche: r.niche,
    source: r.source,
    url: r.url,
    date: r.date,
    content: r.content,
    tokens: new Set(tokenize(`${r.card_name} ${r.niche} ${r.content}`)),
    embedding: JSON.parse(r.embedding_json) as number[],
  }));
  return memoryIndex;
}

export interface SearchFilters {
  query: string;
  source?: string;
  niche?: string;
  afterDate?: string;
  limit?: number;
}

export async function searchKnowledgeBase(filters: SearchFilters): Promise<{
  items: EvidenceItem[];
  cached: boolean;
  totalScanned: number;
}> {
  const limit = Math.min(30, Math.max(1, filters.limit ?? 8));
  const cacheKey = `retrieval:${crypto
    .createHash('md5')
    .update(JSON.stringify({ ...filters, limit }))
    .digest('hex')}`;
  const cached = await getSharedCache<{ items: EvidenceItem[]; totalScanned: number }>(cacheKey);
  if (cached) {
    return { ...cached, cached: true };
  }

  const index = await getIndex();
  const qTokens = tokenize(filters.query);
  const qVec = embedText(filters.query);
  const qLower = filters.query.toLowerCase();

  const filtered = index.filter((item) => {
    if (filters.source && filters.source !== 'all' && item.source !== filters.source) return false;
    if (filters.niche && filters.niche !== 'all' && item.niche !== filters.niche) return false;
    if (filters.afterDate && item.date < filters.afterDate) return false;
    return true;
  });

  // Lexical BM25-like scoring + Dense vector cosine
  const lexicalScored = filtered.map((item) => {
    let lex = 0;
    for (const qt of qTokens) {
      if (item.tokens.has(qt)) {
        lex += 1.2;
      }
      if (item.card_name.toLowerCase().includes(qt)) {
        lex += 0.8;
      }
      const bucket = TOKEN_TO_BUCKET.get(qt);
      if (bucket) {
        const synonyms = SYNONYM_GROUPS[bucket] || [];
        if (synonyms.some((syn) => item.tokens.has(syn))) {
          lex += 0.4;
        }
      }
    }
    if (qLower.length > 3 && item.content.toLowerCase().includes(qLower)) {
      lex += 2.5;
    }
    return { item, lex };
  });

  const vectorScored = filtered.map((item) => ({
    item,
    vec: cosineSim(qVec, item.embedding),
  }));

  const byLexRank = [...lexicalScored]
    .sort((a, b) => b.lex - a.lex)
    .reduce((map, entry, idx) => {
      map.set(entry.item.chunk_id, { rank: idx + 1, score: entry.lex });
      return map;
    }, new Map<string, { rank: number; score: number }>());

  const byVecRank = [...vectorScored]
    .sort((a, b) => b.vec - a.vec)
    .reduce((map, entry, idx) => {
      map.set(entry.item.chunk_id, { rank: idx + 1, score: entry.vec });
      return map;
    }, new Map<string, { rank: number; score: number }>());

  // Reciprocal Rank Fusion (k = 60) + Reranker exact-phrase & recency boost
  const fused = filtered
    .map((item) => {
      const lr = byLexRank.get(item.chunk_id)!;
      const vr = byVecRank.get(item.chunk_id)!;
      const rrf = 1 / (60 + lr.rank) + 1 / (60 + vr.rank);
      const exactBoost = lr.score > 0 ? 0.015 * Math.min(5, lr.score) : 0;
      const recencyBoost = item.date >= '2026-01-01' ? 0.002 : 0;
      const finalScore = rrf + exactBoost + recencyBoost;
      return { item, finalScore, hasSignal: lr.score > 0 || vr.score > 0.2 };
    })
    .filter((x) => qTokens.length === 0 || x.hasSignal)
    .sort((a, b) => b.finalScore - a.finalScore);

  // Deduplicate by card_id so evidence cites distinct cards where possible
  const seenCards = new Set<string>();
  const picked: EvidenceItem[] = [];
  const now = new Date().toISOString();

  for (const row of fused) {
    if (seenCards.has(row.item.card_id)) continue;
    seenCards.add(row.item.card_id);
    picked.push({
      evidence_id: row.item.chunk_id,
      card_id: row.item.card_id,
      card_name: row.item.card_name,
      quote: row.item.content.slice(0, 260),
      source: row.item.source,
      url: row.item.url,
      niche: row.item.niche,
      retrieved_at: now,
      score: Math.round(row.finalScore * 10000) / 10000,
    });
    if (picked.length >= limit) break;
  }

  await setSharedCache(cacheKey, { items: picked, totalScanned: filtered.length }, 10 * 60 * 1000);
  return { items: picked, cached: false, totalScanned: filtered.length };
}

export async function getKnowledgeBaseStats(): Promise<{
  totalCards: number;
  totalChunks: number;
  bySource: Array<{ source: string; count: number }>;
  byNiche: Array<{ niche: string; count: number }>;
  latestIngestion: { run_id: string; source: string; added: number; dropped: number; created_at: string } | null;
  freshness: { recent90d: number; older: number };
}> {
  const db = getDb();
  const cardCount = (await db.query<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM cards')).rows[0].cnt;
  const chunkCount = (await db.query<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM chunks')).rows[0].cnt;
  const bySource = (await db.query<{ source: string; count: number }>(
    'SELECT source, COUNT(*) AS count FROM cards GROUP BY source ORDER BY count DESC'
  )).rows;
  const byNiche = (await db.query<{ niche: string; count: number }>(
    'SELECT niche, COUNT(*) AS count FROM cards GROUP BY niche ORDER BY count DESC'
  )).rows;
  const latestIngestion = (
    await db.query<{
      run_id: string;
      source: string;
      added: number;
      dropped: number;
      created_at: string;
    }>(
      'SELECT run_id, source, added, dropped, created_at FROM ingestion_runs ORDER BY created_at DESC LIMIT 1'
    )
  ).rows[0];
  const recent90d = (await db.query<{ cnt: number }>(
    "SELECT COUNT(*) AS cnt FROM cards WHERE published_at >= '2026-08-01'"
  )).rows[0].cnt;

  return {
    totalCards: cardCount,
    totalChunks: chunkCount,
    bySource,
    byNiche,
    latestIngestion: latestIngestion ?? null,
    freshness: { recent90d, older: Math.max(0, cardCount - recent90d) },
  };
}

export async function verifyEvidenceIdExists(evidenceId: string): Promise<boolean> {
  const index = await getIndex();
  return index.some((c) => c.chunk_id === evidenceId || c.card_id === evidenceId);
}
