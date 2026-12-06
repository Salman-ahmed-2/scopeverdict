import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { getDb, initializeDatabase } from './src/server/db/database';
import { verdictCacheKey } from './src/server/cache/cache';
import {
  checkSharedRateLimit,
  connectSharedCache,
  invalidateSharedCachePrefix,
  setSharedCache,
} from './src/server/cache/sharedCache';
import {
  getOrCreateDemoSession,
  loginUser,
  registerUser,
  requireAuth,
  type AuthenticatedRequest,
} from './src/server/m2/authService';
import {
  getIdeaWithVersions,
  getProfile,
  listUserIdeas,
  saveNewIdeaVersion,
  updateProfile,
} from './src/server/m2/profileService';
import { runScout, type ScoutSource } from './src/server/m4/scouts';
import { ensureSeedKnowledgeBase, ingestCards } from './src/server/m6/ingestion';
import { getKnowledgeBaseStats, searchKnowledgeBase } from './src/server/m6/knowledgeBase';
import { analyzeNiches } from './src/server/m7/nicheAnalyst';
import { runParallelValidationAgents } from './src/server/m9/validationAgents';
import {
  applyChallengePenalty,
  computeVerdict,
  loadVerdictRulesConfig,
} from './src/server/m11/verdictEngine';
import { computeVerdictWithConfiguredService } from './src/server/m11/verdictServiceClient';
import { evaluateSkepticChallenge, screenUserInput } from './src/server/m12/criticGuardrails';
import {
  appendTraceRecord,
  getAgenticMetrics,
  getDriftReport,
  readRunTrace,
  replayRunFromTrace,
  traceBelongsToUser,
  runEvaluationHarness,
  upsertTraceIndex,
} from './src/server/m13/agenticOps';
import {
  answerRunQuestion,
  getRun,
  resolveRunApproval,
  startDiscoverRun,
  startValidateRun,
  startWorkflowWorker,
  subscribeToRun,
} from './src/server/m3/orchestrator';
import {
  validateIdeaInput,
  validateStudentProfile,
  type DimensionName,
  type DimensionScore,
  type EvidenceItem,
  type VerdictResult,
} from './src/server/schemas/contracts';

const PORT = Number(process.env.PORT || 3000);

function asyncRoute<T extends express.Request>(
  handler: (
    req: T,
    res: express.Response,
    next: express.NextFunction
  ) => Promise<void>
): express.RequestHandler {
  return (req, res, next) => {
    void handler(req as T, res, next).catch(next);
  };
}

// Rate limiter for M1 API Gateway
function gatewayRateLimit(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  if (req.path === '/health' || req.path === '/ready' || req.path.endsWith('/events')) {
    next();
    return;
  }
  void checkSharedRateLimit(`gateway:${req.ip || 'local'}`, 1001, 60_000)
    .then((allowed) => {
      if (!allowed) {
        res.status(429).json({ error: 'Rate limit exceeded. Please wait a moment.' });
        return;
      }
      next();
    })
    .catch(next);
}

async function seedDemoBaselineIdeas(): Promise<void> {
  const { user } = await getOrCreateDemoSession();
  const existing = await listUserIdeas(user.id);
  if (existing.length > 0) return;

  const profile = await getProfile(user.id);
  const rules = loadVerdictRulesConfig();

  // Sample 1: Worked Portfolio borderline idea matching Project.md §5.4
  const ev1 = (await searchKnowledgeBase({ query: 'postgres query profiler slow sql explain', limit: 4 })).items;
  const c0 = ev1[0]?.evidence_id || 'card_anc_02_0#c0';
  const c1 = ev1[1]?.evidence_id || 'card_anc_02_1#c0';
  const sampleScores1: DimensionScore[] = [
    {
      dimension: 'demand_pain',
      score: 3.5,
      confidence: 0.8,
      evidence_ids: [c0, c1],
      features: { n_sources: 4, trend_growth: 0.28 },
      reason: `Four independent threads confirm slow SQL explain bottlenecks [${c0}, ${c1}].`,
      rubric_version: 'demand_pain@v3',
      model: 'scorer-lora@v2',
    },
    {
      dimension: 'competition',
      score: 2.0,
      confidence: 0.75,
      evidence_ids: [c0],
      features: { direct_competitors: 4 },
      reason: `Existing APM tools cover production SQL but lack PR-level CI gates [${c0}].`,
      rubric_version: 'competition@v3',
      model: 'scorer-lora@v2',
    },
    {
      dimension: 'differentiation',
      score: 3.0,
      confidence: 0.78,
      evidence_ids: [c1],
      features: { gap_citations: 2 },
      reason: `Automated EXPLAIN plan diffing inside pull requests addresses a clear workflow gap [${c1}].`,
      rubric_version: 'differentiation@v3',
      model: 'scorer-lora@v2',
    },
    {
      dimension: 'feasibility',
      score: 4.0,
      confidence: 0.85,
      evidence_ids: [c0],
      features: { hours_ratio: 0.75 },
      reason: `140h estimated effort fits cleanly inside 288h team capacity [${c0}].`,
      rubric_version: 'feasibility@v3',
      model: 'scorer-lora@v2',
    },
    {
      dimension: 'risk',
      score: 3.5,
      confidence: 0.82,
      evidence_ids: [c0],
      features: { compliance_blocker: false },
      reason: `Reads anonymized query plans only; zero PII exposure [${c0}].`,
      rubric_version: 'risk@v3',
      model: 'scorer-lora@v2',
    },
    {
      dimension: 'learning',
      score: 4.5,
      confidence: 0.88,
      evidence_ids: [c1],
      features: { goal: 'portfolio' },
      reason: `Strong systems + Postgres internals portfolio artifact [${c1}].`,
      rubric_version: 'learning@v3',
      model: 'scorer-lora@v2',
    },
  ];
  const runId1 = 'run_seed_01';
  const verdict1 = computeVerdict({
    idea_id: 'idea_seed_01',
    version: 1,
    run_id: runId1,
    profile,
    scores: sampleScores1,
    n_sources: 4,
    n_platforms: 2,
    estimated_hours: 140,
    risk_blocker: null,
    exact_clone_product: null,
    config: rules,
  });
  await saveNewIdeaVersion(
    user.id,
    'own',
    {
      title: 'PgExplain PR Regression Guard',
      summary: 'GitHub PR check that benchmarks PostgreSQL EXPLAIN ANALYZE plans on staging fixtures before merge.',
      problem: 'Slow SQL sequential scans silently slip into pull requests until production latency spikes.',
      customer: 'Backend developers using PostgreSQL and CI pipelines',
      nicheTags: ['devtools'],
      estimatedHours: 140,
      riskNotes: 'Reads query plans only, no production data.',
      n_sources: 4,
      n_platforms: 2,
      risk_blocker: null,
      exact_clone_product: null,
      evidenceItems: ev1,
    },
    verdict1,
    undefined
  );
  await upsertTraceIndex({
    run_id: runId1,
    user_id: user.id,
    workflow: 'validate',
    cost_usd: 0.00084,
    latency_ms: 420,
    status: 'completed',
  });
  await appendTraceRecord({
    run_id: runId1,
    step_id: 1,
    parent_step: null,
    agent: 'verdict_engine',
    kind: 'decision',
    tool: 'compute_verdict',
    input: 'PgExplain PR Regression Guard',
    output: `${verdict1.verdict} (${verdict1.score}, ${verdict1.stability})`,
    tokens_in: 820,
    tokens_out: 180,
    cost_usd: 0.00084,
    latency_ms: 420,
    retries: 0,
    model: 'scorer-lora@v2',
    cache_hit: false,
    error: null,
    ts: new Date().toISOString(),
  });

  // Sample 2: INSUFFICIENT_EVIDENCE example (Requirement U10)
  const sampleScores2: DimensionScore[] = [
    {
      dimension: 'demand_pain',
      score: 1.5,
      confidence: 0.3,
      evidence_ids: [],
      features: { n_sources: 1 },
      reason: 'Abstained: only 1 niche reference found on 1 platform.',
      rubric_version: 'demand_pain@v3',
      model: 'scorer-lora@v2',
    },
    {
      dimension: 'competition',
      score: 3.0,
      confidence: 0.35,
      evidence_ids: [],
      features: {},
      reason: 'Insufficient competitor evidence in knowledge base.',
      rubric_version: 'competition@v3',
      model: 'scorer-lora@v2',
    },
    {
      dimension: 'differentiation',
      score: 3.0,
      confidence: 0.4,
      evidence_ids: [],
      features: {},
      reason: 'Cannot verify differentiation without multi-platform product records.',
      rubric_version: 'differentiation@v3',
      model: 'scorer-lora@v2',
    },
    {
      dimension: 'feasibility',
      score: 3.2,
      confidence: 0.65,
      evidence_ids: [],
      features: {},
      reason: 'Hardware integration timeline carries uncertainty.',
      rubric_version: 'feasibility@v3',
      model: 'scorer-lora@v2',
    },
    {
      dimension: 'risk',
      score: 3.8,
      confidence: 0.7,
      evidence_ids: [],
      features: {},
      reason: 'Low regulatory risk for non-medical acoustic sensors.',
      rubric_version: 'risk@v3',
      model: 'scorer-lora@v2',
    },
    {
      dimension: 'learning',
      score: 4.2,
      confidence: 0.8,
      evidence_ids: [],
      features: {},
      reason: 'Strong embedded signal processing learning value.',
      rubric_version: 'learning@v3',
      model: 'scorer-lora@v2',
    },
  ];
  const runId2 = 'run_seed_02';
  const verdict2 = computeVerdict({
    idea_id: 'idea_seed_02',
    version: 1,
    run_id: runId2,
    profile,
    scores: sampleScores2,
    n_sources: 1,
    n_platforms: 1,
    estimated_hours: 150,
    risk_blocker: null,
    exact_clone_product: null,
    config: rules,
  });
  await saveNewIdeaVersion(
    user.id,
    'own',
    {
      title: 'FPGA Ultrasonic Bearing Monitor',
      summary: 'Low-power FPGA acoustic sensor node for predictive bearing wear on campus CNC lathes.',
      problem: 'Hardware lab spindles fail without early acoustic anomaly logging.',
      customer: 'Mechanical workshop technicians',
      nicheTags: ['hardware'],
      estimatedHours: 150,
      riskNotes: 'Local workshop telemetry only.',
      n_sources: 1,
      n_platforms: 1,
      risk_blocker: null,
      exact_clone_product: null,
      evidenceItems: [],
    },
    verdict2
  );
  await upsertTraceIndex({
    run_id: runId2,
    user_id: user.id,
    workflow: 'validate',
    cost_usd: 0.00042,
    latency_ms: 210,
    status: 'completed',
  });
}

async function startServer(): Promise<void> {
  await connectSharedCache();
  await initializeDatabase();
  await ensureSeedKnowledgeBase();
  await seedDemoBaselineIdeas();
  startWorkflowWorker();

  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', gatewayRateLimit);

  // Health & Readiness (Guide §3)
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'scopeverdict-gateway', ts: new Date().toISOString() });
  });

  app.get('/api/ready', asyncRoute(async (_req, res) => {
    try {
      await getDb().healthCheck();
      const stats = await getKnowledgeBaseStats();
      res.json({ ready: true, cards: stats.totalCards, chunks: stats.totalChunks });
    } catch (err) {
      res.status(503).json({ ready: false, error: err instanceof Error ? err.message : 'DB error' });
    }
  }));

  app.get('/api/metrics', asyncRoute(async (_req, res) => {
    res.json(await getAgenticMetrics());
  }));

  // Auth routes (M1 -> M2)
  app.post('/api/auth/register', asyncRoute(async (req, res) => {
    const { email, password, name } = (req.body || {}) as {
      email?: string;
      password?: string;
      name?: string;
    };
    const result = await registerUser(String(email || ''), String(password || ''), name);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    const profile = await getProfile(result.user.id);
    res.status(201).json({ token: result.token, user: result.user, profile });
  }));

  app.post('/api/auth/login', asyncRoute(async (req, res) => {
    const { email, password } = (req.body || {}) as { email?: string; password?: string };
    const result = await loginUser(String(email || ''), String(password || ''));
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    const profile = await getProfile(result.user.id);
    res.json({ token: result.token, user: result.user, profile });
  }));

  app.post('/api/auth/demo', asyncRoute(async (_req, res) => {
    const session = await getOrCreateDemoSession();
    const profile = await getProfile(session.user.id);
    res.json({ token: session.token, user: session.user, profile });
  }));

  // Profile routes (M2)
  app.get('/api/profile', requireAuth, asyncRoute(async (req: AuthenticatedRequest, res) => {
    const profile = await getProfile(req.user!.id);
    res.json({ user: req.user, profile });
  }));

  app.put('/api/profile', requireAuth, asyncRoute(async (req: AuthenticatedRequest, res) => {
    const check = validateStudentProfile(req.body);
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }
    const updated = await updateProfile(req.user!.id, check.value);
    await invalidateSharedCachePrefix('verdict:');
    res.json({ profile: updated });
  }));

  // Workflows (M3 Orchestrator)
  app.post('/api/discover', requireAuth, asyncRoute(async (req: AuthenticatedRequest, res) => {
    const nicheWish = String((req.body as { nicheWish?: string })?.nicheWish || 'devtools');
    const run = await startDiscoverRun(req.user!.id, nicheWish);
    res.status(202).json({ runId: run.runId, status: run.status });
  }));

  app.post('/api/validate', requireAuth, asyncRoute(async (req: AuthenticatedRequest, res) => {
    const check = validateIdeaInput(req.body);
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }
    const skipClarify = Boolean((req.body as { skipClarify?: boolean })?.skipClarify);
    const run = await startValidateRun(req.user!.id, check.value, { skipClarify });
    res.status(202).json({ runId: run.runId, status: run.status });
  }));

  app.get('/api/runs/:id', requireAuth, asyncRoute(async (req: AuthenticatedRequest, res) => {
    const run = await getRun(String(req.params.id));
    if (!run || run.userId !== req.user!.id) {
      res.status(404).json({ error: 'Run not found.' });
      return;
    }
    res.json({
      runId: run.runId,
      workflow: run.workflow,
      status: run.status,
      spentUsd: run.spentUsd,
      budgetLimitUsd: run.budgetLimitUsd,
      steps: run.steps,
      pendingQuestion: run.pendingQuestion || null,
      pendingApproval: run.pendingApproval || null,
      discoverResult: run.discoverResult || null,
      validateResult: run.validateResult || null,
      error: run.error || null,
    });
  }));

  app.get('/api/runs/:id/events', requireAuth, asyncRoute(async (req: AuthenticatedRequest, res) => {
    const run = await getRun(String(req.params.id));
    if (!run || run.userId !== req.user!.id) {
      res.status(404).json({ error: 'Run not found.' });
      return;
    }
    await subscribeToRun(run.runId, res);
  }));

  app.post('/api/runs/:id/answer', requireAuth, asyncRoute(async (req: AuthenticatedRequest, res) => {
    const run = await getRun(String(req.params.id));
    if (!run || run.userId !== req.user!.id) {
      res.status(404).json({ error: 'Run not found.' });
      return;
    }
    const answer = String((req.body as { answer?: string })?.answer || '').trim();
    if (!answer) {
      res.status(400).json({ error: 'Answer cannot be empty.' });
      return;
    }
    const ok = await answerRunQuestion(run.runId, answer);
    if (!ok) {
      res.status(409).json({ error: 'Run is not awaiting a clarifying question.' });
      return;
    }
    res.json({ ok: true, status: run.status });
  }));

  app.post('/api/runs/:id/approve', requireAuth, asyncRoute(async (req: AuthenticatedRequest, res) => {
    const run = await getRun(String(req.params.id));
    if (!run || run.userId !== req.user!.id) {
      res.status(404).json({ error: 'Run not found.' });
      return;
    }
    const decision = String((req.body as { decision?: string })?.decision || '');
    if (decision !== 'approve' && decision !== 'decline') {
      res.status(400).json({ error: 'decision must be "approve" or "decline".' });
      return;
    }
    const ok = await resolveRunApproval(run.runId, decision);
    if (!ok) {
      res.status(409).json({ error: 'Run is not awaiting approval.' });
      return;
    }
    res.json({ ok: true, status: run.status });
  }));

  // Ideas, Versions, Challenge, What-If & Compare
  app.get('/api/ideas', requireAuth, asyncRoute(async (req: AuthenticatedRequest, res) => {
    const ideas = await listUserIdeas(req.user!.id);
    res.json({ ideas });
  }));

  app.get('/api/ideas/:id/versions', requireAuth, asyncRoute(async (req: AuthenticatedRequest, res) => {
    const data = await getIdeaWithVersions(req.user!.id, String(req.params.id));
    if (!data) {
      res.status(404).json({ error: 'Idea not found.' });
      return;
    }
    res.json(data);
  }));

  app.post('/api/ideas/:id/challenge', requireAuth, asyncRoute(async (req: AuthenticatedRequest, res) => {
    const data = await getIdeaWithVersions(req.user!.id, String(req.params.id));
    if (!data || data.versions.length === 0) {
      res.status(404).json({ error: 'Idea not found.' });
      return;
    }
    const latest = data.versions[0];
    const body = (req.body || {}) as {
      dimension?: DimensionName;
      objection?: string;
      evidenceIds?: string[];
    };
    const dimension: DimensionName = body.dimension || latest.verdict.weakest_dimension;
    const objectionText = screenUserInput(
      body.objection ||
        `Competitor tools already address ${data.idea.title} workflows with high switching costs.`
    ).cleanText;

    const evidenceItems = (latest.idea_data.evidenceItems || []) as EvidenceItem[];
    const citedIds =
      Array.isArray(body.evidenceIds) && body.evidenceIds.length > 0
        ? body.evidenceIds
        : evidenceItems.slice(0, 1).map((e) => e.evidence_id);

    const check = await evaluateSkepticChallenge(
      dimension,
      objectionText,
      citedIds,
      evidenceItems
    );

    const profile = await getProfile(req.user!.id);
    const rules = loadVerdictRulesConfig();
    const updatedScores = applyChallengePenalty(
      latest.verdict.scores,
      dimension,
      check.accepted,
      0
    );

    const runId = `run_chl_${crypto.randomUUID().slice(0, 6)}`;
    let nextVerdict: VerdictResult;
    try {
      nextVerdict = await computeVerdictWithConfiguredService({
        idea_id: data.idea.id,
        version: latest.version + 1,
        run_id: runId,
        profile,
        scores: updatedScores,
        n_sources: latest.idea_data.n_sources,
        n_platforms: latest.idea_data.n_platforms,
        estimated_hours: latest.idea_data.estimatedHours,
        risk_blocker: latest.idea_data.risk_blocker,
        exact_clone_product: latest.idea_data.exact_clone_product,
        config: rules,
      });
    } catch (error) {
      console.error('Challenge verdict computation failed:', error);
      res.status(502).json({ error: 'Verdict computation service is unavailable.' });
      return;
    }

    const saved = await saveNewIdeaVersion(
      req.user!.id,
      data.idea.source === 'generated' ? 'generated' : 'own',
      latest.idea_data,
      nextVerdict,
      data.idea.id
    );

    await upsertTraceIndex({
      run_id: runId,
      user_id: req.user!.id,
      workflow: 'challenge',
      cost_usd: 0.00018,
      latency_ms: 45,
      status: 'completed',
    });

    res.json({
      challenge: check,
      version: saved.version,
      verdict: saved.verdict,
    });
  }));

  app.post('/api/ideas/:id/whatif', requireAuth, asyncRoute(async (req: AuthenticatedRequest, res) => {
    const data = await getIdeaWithVersions(req.user!.id, String(req.params.id));
    if (!data || data.versions.length === 0) {
      res.status(404).json({ error: 'Idea not found.' });
      return;
    }
    const latest = data.versions[0];
    const body = (req.body || {}) as {
      dimension?: DimensionName | 'hours';
      delta?: number;
      changeLabel?: string;
    };

    const profile = await getProfile(req.user!.id);
    const rules = loadVerdictRulesConfig();
    const runId = `run_wif_${crypto.randomUUID().slice(0, 6)}`;

    let nextEstimatedHours = latest.idea_data.estimatedHours;
    let nextSummary = latest.idea_data.summary;
    let nextScores = [...latest.verdict.scores];

    if (body.dimension === 'hours') {
      nextEstimatedHours = Math.max(20, latest.idea_data.estimatedHours + (Number(body.delta) || -40));
      nextSummary = `${latest.idea_data.summary} [Scope trimmed to ${nextEstimatedHours}h]`;
      const reval = await runParallelValidationAgents(
        {
          title: latest.idea_data.title,
          summary: nextSummary,
          problem: latest.idea_data.problem,
          customer: latest.idea_data.customer,
          nicheTags: latest.idea_data.nicheTags,
          estimatedHours: nextEstimatedHours,
          riskNotes: latest.idea_data.riskNotes || '',
          deepSearch: false,
        },
        profile,
        (latest.idea_data.evidenceItems || []) as EvidenceItem[]
      );
      nextScores = reval.scores;
    } else if (body.dimension) {
      const targetDim = body.dimension;
      const delta = Number(body.delta) || 1.0;
      nextSummary = `${latest.idea_data.summary} [What-If applied: ${body.changeLabel || targetDim}]`;
      nextScores = latest.verdict.scores.map((s) =>
        s.dimension === targetDim
          ? {
              ...s,
              score: Math.round(Math.max(0, Math.min(5, s.score + delta)) * 10) / 10,
              reason: `${s.reason} [What-If refinement: +${delta} via ${body.changeLabel || 'targeted pivot'}]`,
            }
          : s
      );
    }

    let nextVerdict: VerdictResult;
    try {
      nextVerdict = await computeVerdictWithConfiguredService({
        idea_id: data.idea.id,
        version: latest.version + 1,
        run_id: runId,
        profile,
        scores: nextScores,
        n_sources: latest.idea_data.n_sources,
        n_platforms: latest.idea_data.n_platforms,
        estimated_hours: nextEstimatedHours,
        risk_blocker: latest.idea_data.risk_blocker,
        exact_clone_product: latest.idea_data.exact_clone_product,
        config: rules,
      });
    } catch (error) {
      console.error('What-If verdict computation failed:', error);
      res.status(502).json({ error: 'Verdict computation service is unavailable.' });
      return;
    }

    const saved = await saveNewIdeaVersion(
      req.user!.id,
      data.idea.source === 'generated' ? 'generated' : 'own',
      {
        ...latest.idea_data,
        summary: nextSummary,
        estimatedHours: nextEstimatedHours,
      },
      nextVerdict,
      data.idea.id
    );

    await setSharedCache(
      verdictCacheKey(data.idea.id, saved.version, profile.profile_hash, rules.versions.rubrics),
      saved.verdict,
      15 * 60 * 1000
    );

    await upsertTraceIndex({
      run_id: runId,
      user_id: req.user!.id,
      workflow: 'whatif',
      cost_usd: 0.00014,
      latency_ms: 32,
      status: 'completed',
    });

    res.json({
      version: saved.version,
      verdict: saved.verdict,
      idea_data: {
        ...latest.idea_data,
        summary: nextSummary,
        estimatedHours: nextEstimatedHours,
      },
    });
  }));

  app.get('/api/compare', requireAuth, asyncRoute(async (req: AuthenticatedRequest, res) => {
    const idsParam = String(req.query.ids || '');
    const ids = idsParam
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 4);
    const all = await listUserIdeas(req.user!.id);
    const compared =
      ids.length > 0 ? all.filter((item) => ids.includes(item.idea_id)) : all.slice(0, 2);
    res.json({ compared });
  }));

  // Knowledge Base, Niches & Scouts (M4, M5, M6, M7)
  app.post('/api/kb/search', requireAuth, asyncRoute(async (req, res) => {
    const body = (req.body || {}) as {
      query?: string;
      source?: string;
      niche?: string;
      limit?: number;
    };
    const result = await searchKnowledgeBase({
      query: String(body.query || ''),
      source: body.source,
      niche: body.niche,
      limit: body.limit ?? 12,
    });
    res.json(result);
  }));

  app.get('/api/kb/stats', requireAuth, asyncRoute(async (_req, res) => {
    res.json(await getKnowledgeBaseStats());
  }));

  app.get('/api/kb/niches', requireAuth, asyncRoute(async (req, res) => {
    const niche = typeof req.query.niche === 'string' ? req.query.niche : undefined;
    res.json({ niches: await analyzeNiches(niche) });
  }));

  app.post('/api/scouts/run', requireAuth, asyncRoute(async (req, res) => {
    const body = (req.body || {}) as { source?: ScoutSource; query?: string };
    const source: ScoutSource =
      body.source === 'github' ||
      body.source === 'stackoverflow' ||
      body.source === 'ycombinator'
        ? body.source
        : 'hackernews';
    const scoutRes = await runScout(source, String(body.query || 'devtools'));
    const ingestRes = await ingestCards(scoutRes.cards, `manual-scout-${source}`);
    res.json({ ...scoutRes, ingested: ingestRes });
  }));

  // AgenticOps & Documentation routes (M13)
  app.get('/api/ops/overview', requireAuth, asyncRoute(async (_req, res) => {
    const metrics = await getAgenticMetrics();
    const drift = await getDriftReport();
    const evaluation = runEvaluationHarness();
    res.json({ metrics, drift, evaluation });
  }));

  app.get('/api/ops/traces/:runId', requireAuth, asyncRoute(async (req: AuthenticatedRequest, res) => {
    const runId = String(req.params.runId);
    if (!(await traceBelongsToUser(runId, req.user!.id))) {
      res.status(404).json({ error: 'Trace not found.' });
      return;
    }
    const run = await getRun(runId);
    const steps = run?.userId === req.user!.id ? run.steps : await readRunTrace(runId);
    res.json({ runId: req.params.runId, steps });
  }));

  app.post('/api/ops/replay/:runId', requireAuth, asyncRoute(async (req: AuthenticatedRequest, res) => {
    const runId = String(req.params.runId);
    if (!(await traceBelongsToUser(runId, req.user!.id))) {
      res.status(404).json({ error: 'Trace not found.' });
      return;
    }
    const run = await getRun(runId);
    const result = await replayRunFromTrace(
      runId,
      run?.userId === req.user!.id ? run.steps : undefined
    );
    res.json(result);
  }));

  app.post('/api/ops/evaluate', requireAuth, (_req, res) => {
    res.json(runEvaluationHarness());
  });

  app.get('/api/docs/status', requireAuth, (_req, res) => {
    const readSafe = (rel: string): string => {
      const full = path.resolve(process.cwd(), rel);
      return fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : '';
    };
    res.json({
      adrs: ['ADR-001', 'ADR-002', 'ADR-003', 'ADR-004'].map((id) => ({
        id,
        content: readSafe(`docs/decisions/${id}.md`),
      })),
      implementationStatus: readSafe('docs/reports/implementation-status.md'),
      knownLimitations: readSafe('docs/reports/known-limitations.md'),
      aiUsageLog: readSafe('docs/reports/ai-usage-log.md'),
    });
  });

  // Mount Vite dev middleware or serve static dist/ in production
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ScopeVerdict server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
