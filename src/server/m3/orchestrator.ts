import crypto from 'node:crypto';
import type { Response } from 'express';
import { getDb } from '../db/database';
import { verdictCacheKey } from '../cache/cache';
import { setSharedCache } from '../cache/sharedCache';
import { getProfile, saveNewIdeaVersion } from '../m2/profileService';
import { runScout } from '../m4/scouts';
import { ingestCards } from '../m6/ingestion';
import { searchKnowledgeBase } from '../m6/knowledgeBase';
import { runIdeationDebate } from '../m8/ideaGenerator';
import { runParallelValidationAgents, type ValidationIdeaContext } from '../m9/validationAgents';
import { computeVerdictWithConfiguredService } from '../m11/verdictServiceClient';
import { loadVerdictRulesConfig } from '../m11/verdictEngine';
import { checkBudgetApprovalRequired, screenUserInput } from '../m12/criticGuardrails';
import { appendTraceRecord, upsertTraceIndex } from '../m13/agenticOps';
import type { EvidenceItem, TraceRecord, VerdictResult } from '../schemas/contracts';
import {
  claimWorkflowJob,
  completeWorkflowJob,
  enqueueWorkflowJob,
  failExpiredWorkflowJobs,
  failWorkflowJob,
  renewWorkflowJobLease,
  type WorkflowJob,
} from './workflowQueue';

export type RunStatus =
  | 'queued'
  | 'running'
  | 'awaiting_question'
  | 'awaiting_approval'
  | 'completed'
  | 'declined'
  | 'failed';

export interface RunEvent {
  type: 'step' | 'question_required' | 'approval_required' | 'complete' | 'error';
  ts: string;
  data: Record<string, unknown>;
}

export interface OrchestratorRun {
  runId: string;
  userId: string;
  workflow: 'discover' | 'validate';
  status: RunStatus;
  budgetLimitUsd: number;
  spentUsd: number;
  steps: TraceRecord[];
  events: RunEvent[];
  pendingQuestion?: {
    prompt: string;
    field: 'estimatedHours' | 'riskNotes';
    reason: string;
  };
  pendingApproval?: {
    action: string;
    estimatedCostUsd: number;
    budgetLimitUsd: number;
    reason: string;
  };
  validateContext?: ValidationIdeaContext;
  discoverResult?: {
    nicheWish: string;
    survivors: Array<{
      ideaId: string;
      title: string;
      summary: string;
      verdict: VerdictResult;
      debateLog: unknown[];
    }>;
    droppedIdeas: Array<{ title: string; dropReason?: string; debateLog: unknown[] }>;
  };
  validateResult?: {
    ideaId: string;
    version: number;
    verdict: VerdictResult;
    evidenceItems: EvidenceItem[];
  };
  error?: string;
  subscribers: Map<Response, { cursor: number; timer?: NodeJS.Timeout }>;
}

const runs = new Map<string, OrchestratorRun>();
const activeRuns = new Set<string>();
const activeWorkflowJobs = new Map<string, WorkflowJob>();
const refreshingRuns = new Set<string>();
let workerTimer: NodeJS.Timeout | undefined;
let workerTickInProgress = false;

async function persistRun(run: OrchestratorRun): Promise<void> {
  const db = getDb();
  const state = { ...run, subscribers: undefined };
  const now = new Date().toISOString();
  const activeJob = activeWorkflowJobs.get(run.runId);
  const writeSnapshot = async (): Promise<void> => {
    if (activeJob) {
      const owner = (
        await db.query<{ job_id: string }>(
          `SELECT job_id FROM workflow_jobs
           WHERE job_id = ? AND status = 'processing'
             AND lock_token = ? AND locked_until >= ?
           FOR UPDATE`,
          [activeJob.jobId, activeJob.lockToken, now]
        )
      ).rows[0];
      if (!owner) throw new Error(`Workflow worker no longer owns run ${run.runId}.`);
    }

    await db.query(
      `INSERT INTO workflow_runs
         (run_id, user_id, workflow, status, state_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(run_id) DO UPDATE SET
         status = excluded.status,
         state_json = excluded.state_json,
         updated_at = excluded.updated_at`,
      [
        run.runId,
        run.userId,
        run.workflow,
        run.status,
        JSON.stringify(state),
        now,
        now,
      ]
    );
  };

  if (activeJob && db.dialect === 'postgres') {
    await db.transaction(writeSnapshot);
  } else {
    await writeSnapshot();
  }
}

async function emitRunEvent(
  run: OrchestratorRun,
  type: RunEvent['type'],
  data: Record<string, unknown>
): Promise<void> {
  const evt: RunEvent = { type, ts: new Date().toISOString(), data };
  run.events.push(evt);
  await persistRun(run);
  for (const [res, subscription] of run.subscribers) {
    try {
      while (subscription.cursor < run.events.length) {
        const next = run.events[subscription.cursor];
        res.write(`event: ${next.type}\ndata: ${JSON.stringify(next)}\n\n`);
        subscription.cursor += 1;
      }
    } catch {
      if (subscription.timer) clearInterval(subscription.timer);
      run.subscribers.delete(res);
    }
  }
}

function hydrateRun(
  saved: Omit<OrchestratorRun, 'subscribers'>,
  subscribers?: OrchestratorRun['subscribers']
): OrchestratorRun {
  return {
    ...saved,
    subscribers: subscribers || new Map<Response, { cursor: number; timer?: NodeJS.Timeout }>(),
  };
}

async function loadPersistedRun(runId: string): Promise<OrchestratorRun | undefined> {
  const row = (
    await getDb().query<{ state_json: string }>(
      'SELECT state_json FROM workflow_runs WHERE run_id = ?',
      [runId]
    )
  ).rows[0];
  if (!row) return undefined;
  const saved = JSON.parse(row.state_json) as Omit<OrchestratorRun, 'subscribers'>;
  return hydrateRun(saved, runs.get(runId)?.subscribers);
}

async function addTraceStep(
  run: OrchestratorRun,
  partial: Omit<TraceRecord, 'run_id' | 'step_id' | 'ts'>
): Promise<TraceRecord> {
  const record: TraceRecord = {
    run_id: run.runId,
    step_id: run.steps.length + 1,
    ts: new Date().toISOString(),
    ...partial,
  };
  run.steps.push(record);
  run.spentUsd = Math.round((run.spentUsd + record.cost_usd) * 100000) / 100000;
  await appendTraceRecord(record);
  await emitRunEvent(run, 'step', {
    step_id: record.step_id,
    agent: record.agent,
    kind: record.kind,
    tool: record.tool,
    latency_ms: record.latency_ms,
    cost_usd: record.cost_usd,
    spent_usd: run.spentUsd,
    cache_hit: record.cache_hit,
    output: record.output,
  });
  return record;
}

export async function getRun(runId: string): Promise<OrchestratorRun | undefined> {
  const cached = runs.get(runId);
  if (cached && (getDb().dialect !== 'postgres' || activeRuns.has(runId))) {
    return cached;
  }

  const run = await loadPersistedRun(runId);
  if (!run) return undefined;
  if (run.status === 'running' && getDb().dialect !== 'postgres') {
    run.status = 'failed';
    run.error = 'Run was interrupted by a process restart and cannot be resumed.';
    await upsertTraceIndex({
      run_id: run.runId,
      user_id: run.userId,
      workflow: run.workflow,
      cost_usd: run.spentUsd,
      latency_ms: 0,
      status: 'failed',
    });
    run.events.push({
      type: 'error',
      ts: new Date().toISOString(),
      data: { error: run.error },
    });
    await persistRun(run);
  }
  runs.set(runId, run);
  return run;
}

async function refreshRunFromDatabase(runId: string): Promise<void> {
  if (activeRuns.has(runId) || refreshingRuns.has(runId)) return;
  refreshingRuns.add(runId);
  try {
    const fresh = await loadPersistedRun(runId);
    if (!fresh) return;
    runs.set(runId, fresh);
    for (const [res, subscription] of fresh.subscribers) {
      try {
        while (subscription.cursor < fresh.events.length) {
          const evt = fresh.events[subscription.cursor];
          res.write(`event: ${evt.type}\ndata: ${JSON.stringify(evt)}\n\n`);
          subscription.cursor += 1;
        }
      } catch {
        if (subscription.timer) clearInterval(subscription.timer);
        fresh.subscribers.delete(res);
      }
    }
  } finally {
    refreshingRuns.delete(runId);
  }
}

export async function subscribeToRun(runId: string, res: Response): Promise<boolean> {
  const run = await getRun(runId);
  if (!run) return false;
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  // Replay historical events immediately so clients connecting slightly after start never miss steps
  for (const evt of run.events) {
    res.write(`event: ${evt.type}\ndata: ${JSON.stringify(evt)}\n\n`);
  }
  const subscription: { cursor: number; timer?: NodeJS.Timeout } = {
    cursor: run.events.length,
  };
  if (getDb().dialect === 'postgres') {
    subscription.timer = setInterval(() => {
      void refreshRunFromDatabase(runId).catch((error: unknown) => {
        console.error(`Failed to refresh workflow events for ${runId}:`, error);
      });
    }, 1000);
    subscription.timer.unref();
  }
  run.subscribers.set(res, subscription);
  res.on('close', () => {
    if (subscription.timer) clearInterval(subscription.timer);
    run.subscribers.delete(res);
  });
  return true;
}

async function scheduleRun(
  run: OrchestratorRun,
  workflow: WorkflowJob['workflow'],
  payload: Record<string, unknown>
): Promise<void> {
  const db = getDb();
  if (db.dialect === 'postgres') {
    run.status = 'queued';
    await db.transaction(async () => {
      await persistRun(run);
      await enqueueWorkflowJob(run.runId, workflow, payload);
    });
  } else {
    await persistRun(run);
  }
  runs.set(run.runId, run);
}

async function executeWorkflowJob(job: WorkflowJob): Promise<void> {
  const run = await loadPersistedRun(job.runId);
  if (!run) {
    const failed = await failWorkflowJob(job, 'Workflow run snapshot was not found.');
    if (!failed) {
      console.error(`Could not fail missing workflow snapshot job ${job.jobId}; its lease is no longer valid.`);
    }
    return;
  }

  runs.set(run.runId, run);
  activeRuns.add(run.runId);
  activeWorkflowJobs.set(run.runId, job);
  const heartbeat = setInterval(() => {
    void renewWorkflowJobLease(job).then((renewed) => {
      if (!renewed) {
        console.error(`Workflow worker lost the lease for run ${job.runId}.`);
      }
    }).catch((error: unknown) => {
      console.error(`Failed to renew workflow lease for run ${job.runId}:`, error);
    });
  }, 20_000);
  heartbeat.unref();

  try {
    run.status = 'running';
    await persistRun(run);
    if (job.workflow === 'discover') {
      const nicheWish = job.payload.nicheWish;
      if (typeof nicheWish !== 'string') {
        throw new Error('Discover workflow job is missing its niche wish.');
      }
      await executeDiscover(run, nicheWish);
    } else {
      await continueValidateRun(
        run,
        job.payload.clarifiedDone === true,
        job.payload.approvalGranted === true
      );
    }
    await completeWorkflowJob(job);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Workflow job failed.';
    run.status = 'failed';
    run.error = message;
    try {
      await emitRunEvent(run, 'error', { error: message });
    } catch (persistError) {
      console.error(`Failed to persist workflow failure for run ${job.runId}:`, persistError);
    }
    const failed = await failWorkflowJob(job, message);
    if (!failed) {
      console.error(`Could not record failure for workflow job ${job.jobId}; its lease is no longer valid.`);
    }
  } finally {
    clearInterval(heartbeat);
    activeRuns.delete(run.runId);
    activeWorkflowJobs.delete(run.runId);
  }
}

async function workflowWorkerTick(): Promise<void> {
  if (workerTickInProgress || getDb().dialect !== 'postgres') return;
  workerTickInProgress = true;
  try {
    await failExpiredWorkflowJobs();
    const job = await claimWorkflowJob();
    if (job) await executeWorkflowJob(job);
  } catch (error) {
    console.error('Workflow queue worker failed:', error);
  } finally {
    workerTickInProgress = false;
  }
}

export function startWorkflowWorker(): void {
  if (getDb().dialect !== 'postgres' || workerTimer) return;
  void workflowWorkerTick();
  workerTimer = setInterval(() => {
    void workflowWorkerTick();
  }, 500);
  workerTimer.unref();
}

export function stopWorkflowWorker(): void {
  if (workerTimer) clearInterval(workerTimer);
  workerTimer = undefined;
}

export async function startDiscoverRun(
  userId: string,
  nicheWish: string
): Promise<OrchestratorRun> {
  const runId = `run_${crypto.randomUUID().slice(0, 8)}`;
  const budgetLimitUsd = Number(process.env.BUDGET_DEFAULT_USD || 0.15);
  const run: OrchestratorRun = {
    runId,
    userId,
    workflow: 'discover',
    status: 'running',
    budgetLimitUsd,
    spentUsd: 0,
    steps: [],
    events: [],
    subscribers: new Map(),
  };
  await scheduleRun(run, 'discover', { nicheWish });
  if (getDb().dialect !== 'postgres') void executeDiscover(run, nicheWish);
  return run;
}

async function executeDiscover(run: OrchestratorRun, rawWish: string): Promise<void> {
  const startedAt = Date.now();
  try {
    const profile = await getProfile(run.userId);
    const screen = screenUserInput(rawWish);

    await addTraceStep(run, {
      parent_step: null,
      agent: 'critic_guardrails',
      kind: 'decision',
      tool: 'input_rail',
      input: rawWish,
      output: screen.blockedInjection ? 'Sanitized injection attempt' : 'Input clean',
      tokens_in: 40,
      tokens_out: 18,
      cost_usd: 0,
      latency_ms: 8,
      retries: 0,
      model: 'guardrail-v1',
      cache_hit: false,
      error: null,
    });

    const debate = await runIdeationDebate(profile, screen.cleanText);

    await addTraceStep(run, {
      parent_step: 1,
      agent: 'idea_generator',
      kind: 'llm_call',
      tool: 'niche_and_debate',
      input: `niche=${screen.cleanText}, goal=${profile.goal}`,
      output: `Proposed ${debate.survivors.length + debate.droppedIdeas.length} drafts; ${debate.survivors.length} survived Critic debate.`,
      tokens_in: 920,
      tokens_out: 340,
      cost_usd: 0.00052,
      latency_ms: 85,
      retries: 0,
      model: 'ideator-v3',
      cache_hit: false,
      error: null,
    });

    const survivors: NonNullable<OrchestratorRun['discoverResult']>['survivors'] = [];

    for (const draft of debate.survivors) {
      const evSearch = await searchKnowledgeBase({
        query: `${draft.title} ${draft.problem}`,
        niche: draft.nicheTags[0],
        limit: 6,
      });

      await addTraceStep(run, {
        parent_step: 2,
        agent: 'knowledge_base',
        kind: 'tool_call',
        tool: 'hybrid_search',
        input: draft.title,
        output: `Retrieved ${evSearch.items.length} evidence items`,
        tokens_in: 0,
        tokens_out: 0,
        cost_usd: 0,
        latency_ms: 14,
        retries: 0,
        model: 'hybrid-rrf-v1',
        cache_hit: evSearch.cached,
        error: null,
      });

      const valOut = await runParallelValidationAgents(
        {
          title: draft.title,
          summary: draft.summary,
          problem: draft.problem,
          customer: draft.customer,
          nicheTags: draft.nicheTags,
          estimatedHours: draft.estimatedHours,
          riskNotes: draft.riskNotes,
          deepSearch: false,
        },
        profile,
        evSearch.items
      );

      for (const am of valOut.agentMetrics) {
        await addTraceStep(run, {
          parent_step: 2,
          agent: am.agent,
          kind: 'llm_call',
          tool: 'rubric_scorer',
          input: `${draft.title}:${am.dimension}`,
          output: `model=${am.model}`,
          tokens_in: am.tokensIn,
          tokens_out: am.tokensOut,
          cost_usd: am.costUsd,
          latency_ms: am.latencyMs,
          retries: am.retries,
          model: am.model,
          cache_hit: false,
          error: null,
        });
      }

      const verdict = await computeVerdictWithConfiguredService({
        idea_id: 'pending',
        version: 1,
        run_id: run.runId,
        profile,
        scores: valOut.scores,
        n_sources: valOut.n_sources,
        n_platforms: valOut.n_platforms,
        estimated_hours: draft.estimatedHours,
        risk_blocker: valOut.risk_blocker,
        exact_clone_product: valOut.exact_clone_product,
      });

      const saved = await saveNewIdeaVersion(
        run.userId,
        'generated',
        {
          title: draft.title,
          summary: draft.summary,
          problem: draft.problem,
          customer: draft.customer,
          nicheTags: draft.nicheTags,
          estimatedHours: draft.estimatedHours,
          riskNotes: draft.riskNotes,
          n_sources: valOut.n_sources,
          n_platforms: valOut.n_platforms,
          risk_blocker: valOut.risk_blocker,
          exact_clone_product: valOut.exact_clone_product,
          evidenceItems: evSearch.items,
        },
        verdict
      );

      await addTraceStep(run, {
        parent_step: 2,
        agent: 'verdict_engine',
        kind: 'decision',
        tool: 'compute_verdict',
        input: saved.ideaId,
        output: `${saved.verdict.verdict} (${saved.verdict.score}, ${saved.verdict.stability})`,
        tokens_in: 0,
        tokens_out: 0,
        cost_usd: 0,
        latency_ms: 4,
        retries: 0,
        model: 'm11-deterministic',
        cache_hit: false,
        error: null,
      });

      survivors.push({
        ideaId: saved.ideaId,
        title: draft.title,
        summary: draft.summary,
        verdict: saved.verdict,
        debateLog: draft.debateLog,
      });
    }

    survivors.sort((a, b) => b.verdict.score - a.verdict.score);

    run.discoverResult = {
      nicheWish: screen.cleanText,
      survivors,
      droppedIdeas: debate.droppedIdeas.map((d) => ({
        title: d.title,
        dropReason: d.dropReason,
        debateLog: d.debateLog,
      })),
    };
    run.status = 'completed';

    await upsertTraceIndex({
      run_id: run.runId,
      user_id: run.userId,
      workflow: 'discover',
      cost_usd: run.spentUsd,
      latency_ms: Date.now() - startedAt,
      status: 'completed',
    });

    await emitRunEvent(run, 'complete', { discoverResult: run.discoverResult });
  } catch (err) {
    run.status = 'failed';
    run.error = err instanceof Error ? err.message : 'Discover workflow failed';
    await upsertTraceIndex({
      run_id: run.runId,
      user_id: run.userId,
      workflow: 'discover',
      cost_usd: run.spentUsd,
      latency_ms: Date.now() - startedAt,
      status: 'failed',
    });
    try {
      await emitRunEvent(run, 'error', { error: run.error });
    } catch (persistError) {
      console.error('Failed to persist discover run failure:', persistError);
    }
  }
}

export async function startValidateRun(
  userId: string,
  context: ValidationIdeaContext,
  options?: { skipClarify?: boolean }
): Promise<OrchestratorRun> {
  const runId = `run_${crypto.randomUUID().slice(0, 8)}`;
  const budgetLimitUsd = Number(process.env.BUDGET_DEFAULT_USD || 0.15);
  const screenTitle = screenUserInput(context.title);
  const screenSummary = screenUserInput(context.summary);
  const screenProblem = screenUserInput(context.problem);

  const cleanContext: ValidationIdeaContext = {
    ...context,
    title: screenTitle.cleanText,
    summary: screenSummary.cleanText,
    problem: screenProblem.cleanText,
  };

  const run: OrchestratorRun = {
    runId,
    userId,
    workflow: 'validate',
    status: 'running',
    budgetLimitUsd,
    spentUsd: 0,
    steps: [],
    events: [],
    validateContext: cleanContext,
    subscribers: new Map(),
  };
  await scheduleRun(run, 'validate', {
    clarifiedDone: Boolean(options?.skipClarify),
    approvalGranted: false,
  });
  if (getDb().dialect !== 'postgres') {
    void continueValidateRun(run, Boolean(options?.skipClarify), false);
  }
  return run;
}

async function continueValidateRun(
  run: OrchestratorRun,
  clarifiedDone: boolean,
  approvalGranted: boolean
): Promise<void> {
  const startedAt = Date.now();
  const ctx = run.validateContext!;
  try {
    const profile = await getProfile(run.userId);
    const availableHours =
      profile.hours_per_week * profile.weeks_available * profile.team_size;

    if (run.steps.length === 0) {
      await addTraceStep(run, {
        parent_step: null,
        agent: 'critic_guardrails',
        kind: 'decision',
        tool: 'input_rail',
        input: ctx.title,
        output: 'Validated payload and screened for prompt injection',
        tokens_in: 45,
        tokens_out: 15,
        cost_usd: 0,
        latency_ms: 6,
        retries: 0,
        model: 'guardrail-v1',
        cache_hit: false,
        error: null,
      });
    }

    // Clarifying question when risk/compliance clarity is missing or effort estimate sits on feasibility boundary
    if (!clarifiedDone && (!ctx.riskNotes.trim() || Math.abs(ctx.estimatedHours - availableHours) <= 15)) {
      run.status = 'awaiting_question';
      run.pendingQuestion = {
        field: 'riskNotes',
        prompt: !ctx.riskNotes.trim()
          ? 'Will your MVP handle private user data, restricted APIs, or paid GPU/external compute?'
          : `Estimated effort (${ctx.estimatedHours}h) is near your ${availableHours}h capacity. Will your MVP use any restricted APIs, private PII, or paid GPU compute?`,
        reason: 'Answer directly determines the Risk hard gate and Feasibility margin.',
      };
      await emitRunEvent(run, 'question_required', { question: run.pendingQuestion });
      return;
    }

    // Budget approval gate when deepSearch triggers live multi-source scouts + hosted LLM fallback
    if (ctx.deepSearch && !approvalGranted) {
      const gate = checkBudgetApprovalRequired(run.spentUsd, 0.22, run.budgetLimitUsd);
      if (gate.required) {
        run.status = 'awaiting_approval';
        run.pendingApproval = {
          action: 'deep_search_scouts_and_hosted_llm',
          estimatedCostUsd: gate.projectedTotalUsd,
          budgetLimitUsd: gate.limitUsd,
          reason: `Live multi-platform deep search + hosted rubric verification projects $${gate.projectedTotalUsd.toFixed(2)} (exceeds $${gate.limitUsd.toFixed(2)} default run cap).`,
        };
        await emitRunEvent(run, 'approval_required', { approval: run.pendingApproval });
        return;
      }
    }

    // Optional live M4+M5 scouts on approved deepSearch
    if (ctx.deepSearch && approvalGranted) {
      const scoutRes = await runScout('hackernews', ctx.title);
      if (scoutRes.cards.length > 0) {
        await ingestCards(scoutRes.cards, 'on-demand-scout');
      }
      await addTraceStep(run, {
        parent_step: 1,
        agent: 'scout_agents',
        kind: 'tool_call',
        tool: 'm5_controlled_fetch',
        input: ctx.title,
        output: `live=${scoutRes.liveFetched}, cards=${scoutRes.cards.length}`,
        tokens_in: 0,
        tokens_out: 0,
        cost_usd: 0.0002,
        latency_ms: 110,
        retries: 0,
        model: 'm4-scout',
        cache_hit: false,
        error: null,
      });
    }

    // Hybrid RAG Search (M6)
    const searchRes = await searchKnowledgeBase({
      query: `${ctx.title} ${ctx.summary} ${ctx.problem}`,
      niche: ctx.nicheTags[0],
      limit: 8,
    });

    // If the query explicitly has zero relevant niche/term evidence (e.g., hyper-obscure hardware test),
    // filter to strong matches so INSUFFICIENT_EVIDENCE triggers honestly instead of forcing unrelated citations.
    const strongEvidence = searchRes.items.filter((e) => (e.score ?? 0) >= 0.032);
    const usedEvidence = strongEvidence.length > 0 ? strongEvidence : searchRes.items.slice(0, 1);

    await addTraceStep(run, {
      parent_step: 1,
      agent: 'knowledge_base',
      kind: 'tool_call',
      tool: 'hybrid_search',
      input: `${ctx.title} [${ctx.nicheTags.join(',')}]`,
      output: `Retrieved ${usedEvidence.length} relevant evidence items (cache=${searchRes.cached})`,
      tokens_in: 0,
      tokens_out: 0,
      cost_usd: 0,
      latency_ms: 15,
      retries: 0,
      model: 'hybrid-rrf-v1',
      cache_hit: searchRes.cached,
      error: null,
    });

    // 4 Parallel Validation Scorers (M9 + M10)
    const valOut = await runParallelValidationAgents(ctx, profile, usedEvidence);
    for (const am of valOut.agentMetrics) {
      await addTraceStep(run, {
        parent_step: 2,
        agent: am.agent,
        kind: 'llm_call',
        tool: 'rubric_scorer',
        input: `${ctx.title}:${am.dimension}`,
        output: `model=${am.model}, fallback=${am.fallbackUsed}`,
        tokens_in: am.tokensIn,
        tokens_out: am.tokensOut,
        cost_usd: am.costUsd,
        latency_ms: am.latencyMs,
        retries: am.retries,
        model: am.model,
        cache_hit: false,
        error: null,
      });
    }

    const rules = loadVerdictRulesConfig();
    const verdict = await computeVerdictWithConfiguredService({
      idea_id: 'pending',
      version: 1,
      run_id: run.runId,
      profile,
      scores: valOut.scores,
      n_sources: valOut.n_sources,
      n_platforms: valOut.n_platforms,
      estimated_hours: ctx.estimatedHours,
      risk_blocker: valOut.risk_blocker,
      exact_clone_product: valOut.exact_clone_product,
      config: rules,
    });

    const saved = await saveNewIdeaVersion(
      run.userId,
      'own',
      {
        title: ctx.title,
        summary: ctx.summary,
        problem: ctx.problem,
        customer: ctx.customer,
        nicheTags: ctx.nicheTags,
        estimatedHours: ctx.estimatedHours,
        riskNotes: ctx.riskNotes,
        n_sources: valOut.n_sources,
        n_platforms: valOut.n_platforms,
        risk_blocker: valOut.risk_blocker,
        exact_clone_product: valOut.exact_clone_product,
        evidenceItems: usedEvidence,
      },
      verdict
    );

    const vKey = verdictCacheKey(
      saved.ideaId,
      saved.version,
      profile.profile_hash,
      rules.versions.rubrics
    );
    await setSharedCache(vKey, saved.verdict, 15 * 60 * 1000);

    await addTraceStep(run, {
      parent_step: 2,
      agent: 'verdict_engine',
      kind: 'decision',
      tool: 'compute_verdict',
      input: saved.ideaId,
      output: `${saved.verdict.verdict} (score=${saved.verdict.score}, stability=${saved.verdict.stability})`,
      tokens_in: 0,
      tokens_out: 0,
      cost_usd: 0,
      latency_ms: 4,
      retries: 0,
      model: 'm11-deterministic',
      cache_hit: false,
      error: null,
    });

    run.validateResult = {
      ideaId: saved.ideaId,
      version: saved.version,
      verdict: saved.verdict,
      evidenceItems: usedEvidence,
    };
    run.status = 'completed';

    await upsertTraceIndex({
      run_id: run.runId,
      user_id: run.userId,
      workflow: 'validate',
      cost_usd: run.spentUsd,
      latency_ms: Date.now() - startedAt,
      status: 'completed',
    });

    await emitRunEvent(run, 'complete', { validateResult: run.validateResult });
  } catch (err) {
    run.status = 'failed';
    run.error = err instanceof Error ? err.message : 'Validate workflow failed';
    await upsertTraceIndex({
      run_id: run.runId,
      user_id: run.userId,
      workflow: 'validate',
      cost_usd: run.spentUsd,
      latency_ms: Date.now() - startedAt,
      status: 'failed',
    });
    try {
      await emitRunEvent(run, 'error', { error: run.error });
    } catch (persistError) {
      console.error('Failed to persist validation run failure:', persistError);
    }
  }
}

export async function answerRunQuestion(runId: string, answer: string): Promise<boolean> {
  const run = await getRun(runId);
  if (!run || run.status !== 'awaiting_question' || !run.validateContext) {
    return false;
  }
  const clean = screenUserInput(answer).cleanText;
  if (getDb().dialect === 'postgres') {
    return queueValidateContinuation(runId, 'awaiting_question', {
      answer: clean,
      approvalGranted: false,
    });
  }
  if (run.pendingQuestion?.field === 'riskNotes') {
    run.validateContext.riskNotes = clean;
  }
  run.pendingQuestion = undefined;
  run.status = 'running';
  await persistRun(run);
  void continueValidateRun(run, true, false);
  return true;
}

async function queueValidateContinuation(
  runId: string,
  expectedStatus: 'awaiting_question' | 'awaiting_approval',
  options: { answer?: string; decision?: 'approve' | 'decline'; approvalGranted: boolean }
): Promise<boolean> {
  const db = getDb();
  let updatedRun: OrchestratorRun | undefined;
  const now = new Date().toISOString();
  await db.transaction(async () => {
    const row = (
      await db.query<{ status: RunStatus; state_json: string }>(
        'SELECT status, state_json FROM workflow_runs WHERE run_id = ?',
        [runId]
      )
    ).rows[0];
    if (!row || row.status !== expectedStatus) return;

    const state = JSON.parse(row.state_json) as Omit<OrchestratorRun, 'subscribers'>;
    if (options.answer !== undefined) {
      if (!state.validateContext) return;
      if (state.pendingQuestion?.field === 'riskNotes') {
        state.validateContext.riskNotes = options.answer;
      }
      state.pendingQuestion = undefined;
    }
    if (options.decision) {
      if (options.decision === 'decline' && state.validateContext) {
        state.validateContext.deepSearch = false;
      }
      const approval = state.pendingApproval;
      await db.query(
        `INSERT INTO approvals
           (id, run_id, action, estimated_cost_usd, decision, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          `apr_${crypto.randomUUID().slice(0, 8)}`,
          runId,
          approval?.action || 'deep_search',
          approval?.estimatedCostUsd || 0,
          options.decision,
          now,
        ]
      );
      state.pendingApproval = undefined;
    }

    state.status = 'queued';
    const updated = await db.query(
      `UPDATE workflow_runs
       SET status = 'queued', state_json = ?, updated_at = ?
       WHERE run_id = ? AND status = ?`,
      [JSON.stringify(state), now, runId, expectedStatus]
    );
    if (updated.rowCount !== 1) return;
    await enqueueWorkflowJob(runId, 'validate', {
      clarifiedDone: true,
      approvalGranted: options.approvalGranted,
    });
    updatedRun = hydrateRun(state, runs.get(runId)?.subscribers);
  });

  if (!updatedRun) return false;
  runs.set(runId, updatedRun);
  return true;
}

export async function resolveRunApproval(runId: string, decision: 'approve' | 'decline'): Promise<boolean> {
  const run = await getRun(runId);
  if (!run || run.status !== 'awaiting_approval') {
    return false;
  }
  if (getDb().dialect === 'postgres') {
    return queueValidateContinuation(runId, 'awaiting_approval', {
      decision,
      approvalGranted: decision === 'approve',
    });
  }
  const db = getDb();
  await db.query(
    'INSERT INTO approvals (id, run_id, action, estimated_cost_usd, decision, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [
      `apr_${crypto.randomUUID().slice(0, 8)}`,
      runId,
      run.pendingApproval?.action || 'deep_search',
      run.pendingApproval?.estimatedCostUsd || 0,
      decision,
      new Date().toISOString(),
    ]
  );

  run.pendingApproval = undefined;
  if (decision === 'decline') {
    // Continue without expensive deep search instead of crashing
    if (run.validateContext) {
      run.validateContext.deepSearch = false;
    }
    run.status = 'running';
    await persistRun(run);
    void continueValidateRun(run, true, false);
    return true;
  }

  run.status = 'running';
  await persistRun(run);
  void continueValidateRun(run, true, true);
  return true;
}
