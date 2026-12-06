import express from 'express';
import { pathToFileURL } from 'node:url';
import { getKnowledgeBaseStats, searchKnowledgeBase } from '../../src/server/m6/knowledgeBase';
import { getDb } from '../../src/server/db/database';
import { connectSharedCache } from '../../src/server/cache/sharedCache';
import { requireInternalServiceAuth } from '../internalAuth';

export function createKnowledgeBaseServiceApp(): express.Express {
  const app = express();
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'scopeverdict-kb' });
  });
  app.get('/api/ready', async (_req, res) => {
    try {
      await getDb().healthCheck();
      const stats = await getKnowledgeBaseStats();
      if (stats.totalCards === 0) {
        res.status(503).json({ ready: false, reason: 'Knowledge base has no indexed cards yet.' });
        return;
      }
      res.json({ ready: true, totalCards: stats.totalCards });
    } catch (error) {
      console.error('Knowledge base readiness check failed:', error);
      res.status(503).json({ ready: false, error: 'Knowledge base is unavailable.' });
    }
  });

  app.use('/api', requireInternalServiceAuth);
  app.get('/api/knowledge/stats', async (_req, res) => {
    try {
      res.json(await getKnowledgeBaseStats());
    } catch (error) {
      console.error('Knowledge base stats request failed:', error);
      res.status(500).json({ error: 'Knowledge base stats are unavailable.' });
    }
  });

  app.post('/api/knowledge/search', async (req, res) => {
    const query: unknown = req.body?.query;
    if (typeof query !== 'string' || !query.trim() || query.length > 1000) {
      res.status(400).json({ error: 'query must be a non-empty string of at most 1000 characters.' });
      return;
    }
    const { source, niche, afterDate, limit } = req.body as {
      source?: unknown;
      niche?: unknown;
      afterDate?: unknown;
      limit?: unknown;
    };
    if (
      (source !== undefined && typeof source !== 'string') ||
      (niche !== undefined && typeof niche !== 'string') ||
      (afterDate !== undefined && typeof afterDate !== 'string') ||
      (limit !== undefined && (typeof limit !== 'number' || !Number.isFinite(limit)))
    ) {
      res.status(400).json({ error: 'Search filters have invalid types.' });
      return;
    }
    try {
      const result = await searchKnowledgeBase({
        query,
        source: source as string | undefined,
        niche: niche as string | undefined,
        afterDate: afterDate as string | undefined,
        limit: limit as number | undefined,
      });
      res.json(result);
    } catch (error) {
      console.error('Knowledge base search failed:', error);
      res.status(500).json({ error: 'Knowledge base search failed.' });
    }
  });

  return app;
}

export async function startKnowledgeBaseService(): Promise<void> {
  await connectSharedCache();
  const port = Number(process.env.PORT || 8003);
  createKnowledgeBaseServiceApp().listen(port, '0.0.0.0', () => {
    console.log(`Knowledge base service listening on port ${port}`);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void startKnowledgeBaseService().catch((error) => {
    console.error('Knowledge Base service failed to start:', error);
    process.exitCode = 1;
  });
}
