import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ensureSeedKnowledgeBase } from './ingestion';
import { getKnowledgeBaseStats, searchKnowledgeBase } from './knowledgeBase';

test('M6i seeds >= 1,500 cards from >= 3 sources and M6 hybrid search clears >= 0.75 Recall@5 on 20 queries', async () => {
  await ensureSeedKnowledgeBase();
  const stats = await getKnowledgeBaseStats();
  assert.ok(stats.totalCards >= 1500, `Expected >= 1500 cards, got ${stats.totalCards}`);
  assert.ok(stats.bySource.length >= 3, `Expected >= 3 sources, got ${stats.bySource.length}`);

  const queriesPath = path.resolve(process.cwd(), 'eval', 'retrieval', 'queries.json');
  const queries = JSON.parse(fs.readFileSync(queriesPath, 'utf8')) as Array<{
    id: string;
    query: string;
    expectedNiche: string;
    expectedTerms: string[];
  }>;

  assert.equal(queries.length, 20);
  let hits = 0;
  for (const q of queries) {
    const res = await searchKnowledgeBase({ query: q.query, limit: 5 });
    const matched = res.items.some(
      (item) =>
        item.niche === q.expectedNiche ||
        q.expectedTerms.some((t) => item.quote.toLowerCase().includes(t))
    );
    if (matched) hits += 1;
  }

  const recallAt5 = hits / queries.length;
  assert.ok(recallAt5 >= 0.75, `Expected Recall@5 >= 0.75, got ${recallAt5}`);
});
