import crypto from 'node:crypto';
import { getDb } from '../db/database';
import { computeProfileHash } from '../cache/cache';
import { createDefaultProfile } from './authService';
import type {
  ComputeType,
  GoalType,
  StudentProfile,
  VerdictResult,
} from '../schemas/contracts';

export async function getProfile(
  userId: string
): Promise<StudentProfile & { profile_hash: string }> {
  const db = getDb();
  const row = (
    await db.query<{
      user_id: string;
      skills: string;
      hours_per_week: number;
      weeks_available: number;
      team_size: number;
      compute: ComputeType;
      goal: GoalType;
      interests: string;
      profile_hash: string;
    }>(
      `SELECT user_id, skills, hours_per_week, weeks_available, team_size, compute, goal, interests, profile_hash
       FROM profiles WHERE user_id = ?`,
      [userId]
    )
  ).rows[0];

  if (!row) {
    const def = await createDefaultProfile(userId);
    return { ...def, profile_hash: computeProfileHash(def) };
  }

  return {
    user_id: row.user_id,
    skills: JSON.parse(row.skills) as string[],
    hours_per_week: row.hours_per_week,
    weeks_available: row.weeks_available,
    team_size: row.team_size,
    compute: row.compute,
    goal: row.goal,
    interests: JSON.parse(row.interests) as string[],
    profile_hash: row.profile_hash,
  };
}

export async function updateProfile(
  userId: string,
  next: Omit<StudentProfile, 'user_id'>
): Promise<StudentProfile & { profile_hash: string }> {
  const db = getDb();
  const full: StudentProfile = { user_id: userId, ...next };
  const profileHash = computeProfileHash(full);
  const now = new Date().toISOString();

  await db.query(
    `INSERT INTO profiles (user_id, skills, hours_per_week, weeks_available, team_size, compute, goal, interests, profile_hash, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       skills = excluded.skills,
       hours_per_week = excluded.hours_per_week,
       weeks_available = excluded.weeks_available,
       team_size = excluded.team_size,
       compute = excluded.compute,
       goal = excluded.goal,
       interests = excluded.interests,
       profile_hash = excluded.profile_hash,
       updated_at = excluded.updated_at`,
    [
      userId,
      JSON.stringify(full.skills),
      full.hours_per_week,
      full.weeks_available,
      full.team_size,
      full.compute,
      full.goal,
      JSON.stringify(full.interests),
      profileHash,
      now,
    ]
  );

  return { ...full, profile_hash: profileHash };
}

export interface StoredIdeaPayload {
  title: string;
  summary: string;
  problem: string;
  customer: string;
  nicheTags: string[];
  estimatedHours: number;
  riskNotes?: string;
  n_sources: number;
  n_platforms: number;
  risk_blocker: string | null;
  exact_clone_product: string | null;
  evidenceItems: unknown[];
}

export async function saveNewIdeaVersion(
  userId: string,
  source: 'own' | 'generated',
  ideaPayload: StoredIdeaPayload,
  verdict: VerdictResult,
  existingIdeaId?: string
): Promise<{ ideaId: string; version: number; versionId: string; verdict: VerdictResult }> {
  const db = getDb();
  const now = new Date().toISOString();
  const ideaId = existingIdeaId || `idea_${crypto.randomUUID().slice(0, 8)}`;

  return db.transaction(async () => {
    let nextVersion = 1;
    if (existingIdeaId) {
      const ownedIdea = (await db.query<{ id: string }>(
        'SELECT id FROM ideas WHERE id = ? AND user_id = ?',
        [existingIdeaId, userId]
      )).rows[0];
      if (!ownedIdea) {
        throw new Error('Idea not found or not owned by the authenticated user.');
      }
      const maxRow = (await db.query<{ max_v: number }>(
        'SELECT COALESCE(MAX(version), 0) AS max_v FROM idea_versions WHERE idea_id = ?',
        [existingIdeaId]
      )).rows[0];
      nextVersion = (maxRow?.max_v || 0) + 1;
    } else {
      await db.query(
        'INSERT INTO ideas (id, user_id, title, source, created_at) VALUES (?, ?, ?, ?, ?)',
        [ideaId, userId, ideaPayload.title, source, now]
      );
    }

    const versionId = `ver_${crypto.randomUUID().slice(0, 8)}`;
    const finalizedVerdict: VerdictResult = {
      ...verdict,
      idea_id: ideaId,
      version: nextVersion,
    };

    await db.query(
      'INSERT INTO idea_versions (id, idea_id, version, text_json, created_at) VALUES (?, ?, ?, ?, ?)'
    , [versionId, ideaId, nextVersion, JSON.stringify(ideaPayload), now]);

    const verdictId = `vrd_${crypto.randomUUID().slice(0, 8)}`;
    await db.query(
      `INSERT INTO verdicts (id, version_id, run_id, verdict, stability, score, confidence, payload_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        verdictId,
        versionId,
        finalizedVerdict.run_id,
        finalizedVerdict.verdict,
        finalizedVerdict.stability,
        finalizedVerdict.score,
        finalizedVerdict.confidence,
        JSON.stringify(finalizedVerdict),
        now,
      ]
    );

    for (const ds of finalizedVerdict.scores) {
      await db.query(
        `INSERT INTO dimension_scores (id, verdict_id, dimension, score, confidence, evidence_json, reason)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          `ds_${crypto.randomUUID().slice(0, 8)}`,
          verdictId,
          ds.dimension,
          ds.score,
          ds.confidence,
          JSON.stringify(ds.evidence_ids),
          ds.reason,
        ]
      );
    }

    return { ideaId, version: nextVersion, versionId, verdict: finalizedVerdict };
  });
}

export async function listUserIdeas(userId: string): Promise<Array<{
  idea_id: string;
  title: string;
  source: string;
  created_at: string;
  latest_version: number;
  verdict: VerdictResult;
  idea_data: StoredIdeaPayload;
}>> {
  const db = getDb();
  const rows = (
    await db.query<{
      idea_id: string;
      title: string;
      source: string;
      created_at: string;
      latest_version: number;
      text_json: string;
      payload_json: string;
    }>(
      `SELECT i.id AS idea_id, i.title, i.source, i.created_at,
              iv.version AS latest_version, iv.text_json, v.payload_json
       FROM ideas i
       JOIN idea_versions iv ON iv.idea_id = i.id
       JOIN verdicts v ON v.version_id = iv.id
       WHERE i.user_id = ?
         AND iv.version = (SELECT MAX(iv2.version) FROM idea_versions iv2 WHERE iv2.idea_id = i.id)
       ORDER BY i.created_at DESC, iv.version DESC`,
      [userId]
    )
  ).rows;

  return rows.map((r) => ({
    idea_id: r.idea_id,
    title: r.title,
    source: r.source,
    created_at: r.created_at,
    latest_version: r.latest_version,
    idea_data: JSON.parse(r.text_json) as StoredIdeaPayload,
    verdict: JSON.parse(r.payload_json) as VerdictResult,
  }));
}

export async function getIdeaWithVersions(
  userId: string,
  ideaId: string
): Promise<{
  idea: { id: string; title: string; source: string; created_at: string };
  versions: Array<{
    version: number;
    created_at: string;
    idea_data: StoredIdeaPayload;
    verdict: VerdictResult;
  }>;
} | null> {
  const db = getDb();
  const idea = (await db.query<{
    id: string;
    title: string;
    source: string;
    created_at: string;
  }>(
    'SELECT id, title, source, created_at FROM ideas WHERE id = ? AND user_id = ?',
    [ideaId, userId]
  )).rows[0];
  if (!idea) return null;

  const rows = (
    await db.query<{
      version: number;
      created_at: string;
      text_json: string;
      payload_json: string;
    }>(
      `SELECT iv.version, iv.created_at, iv.text_json, v.payload_json
       FROM idea_versions iv
       JOIN verdicts v ON v.version_id = iv.id
       WHERE iv.idea_id = ?
       ORDER BY iv.version DESC`,
      [ideaId]
    )
  ).rows;

  return {
    idea,
    versions: rows.map((r) => ({
      version: r.version,
      created_at: r.created_at,
      idea_data: JSON.parse(r.text_json) as StoredIdeaPayload,
      verdict: JSON.parse(r.payload_json) as VerdictResult,
    })),
  };
}
