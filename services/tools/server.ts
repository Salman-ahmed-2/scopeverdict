import express from 'express';
import { pathToFileURL } from 'node:url';
import { connectSharedCache } from '../../src/server/cache/sharedCache';
import { fetchThroughToolLayer } from '../../src/server/m5/toolLayer';
import { requireInternalServiceAuth } from '../internalAuth';

function isRequestHeaders(value: unknown): value is Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const entries = Object.entries(value);
  return (
    entries.length <= 20 &&
    entries.every(
      ([name, headerValue]) =>
        /^[A-Za-z0-9-]{1,100}$/.test(name) &&
        typeof headerValue === 'string' &&
        headerValue.length <= 8192 &&
        !/[\r\n]/.test(headerValue)
    )
  );
}

export function createToolsServiceApp(): express.Express {
  const app = express();
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'scopeverdict-tools' });
  });
  app.get('/api/ready', (_req, res) => {
    res.json({ ready: true, sharedCacheConfigured: Boolean(process.env.REDIS_URL) });
  });

  app.use('/api', requireInternalServiceAuth);
  app.post('/api/tools/fetch', async (req, res) => {
    const url: unknown = req.body?.url;
    const requestedTimeout: unknown = req.body?.timeoutMs;
    const requestedHeaders: unknown = req.body?.headers;
    if (typeof url !== 'string' || !url.trim()) {
      res.status(400).json({ error: 'url must be a non-empty string.' });
      return;
    }
    if (
      requestedTimeout !== undefined &&
      (typeof requestedTimeout !== 'number' || !Number.isFinite(requestedTimeout))
    ) {
      res.status(400).json({ error: 'timeoutMs must be a number.' });
      return;
    }
    if (requestedHeaders !== undefined && !isRequestHeaders(requestedHeaders)) {
      res.status(400).json({ error: 'headers must be an object of safe string header values.' });
      return;
    }
    const timeoutMs =
      typeof requestedTimeout === 'number'
        ? Math.min(10000, Math.max(1000, requestedTimeout))
        : 6000;
    try {
      const result = await fetchThroughToolLayer(url, {
        timeoutMs,
        headers: requestedHeaders,
      });
      res.status(result.ok ? 200 : 422).json(result);
    } catch (error) {
      console.error('External tool fetch failed:', error);
      res.status(502).json({ error: 'External tool fetch failed.' });
    }
  });

  return app;
}

export async function startToolsService(): Promise<void> {
  if (process.env.REDIS_URL) await connectSharedCache();
  const port = Number(process.env.PORT || 8002);
  createToolsServiceApp().listen(port, '0.0.0.0', () => {
    console.log(`Tools service listening on port ${port}`);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startToolsService().catch((error: unknown) => {
    console.error('Tools service failed to start:', error);
    process.exitCode = 1;
  });
}
