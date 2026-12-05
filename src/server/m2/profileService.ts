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

export function getProfile(userId: string): StudentProfile & { profile_hash: string } {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT user_id, skills, hours_per_week, weeks_available, team_size, compute, goal, interests, profile_hash
       FROM profiles WHERE user_id = ?`
    )
    .get(userId) as
    | {
        user_id: string;
        skills: string;
        hours_per_week: number;
        weeks_available: number;
        team_size: number;
        compute: ComputeType;
        goal: GoalType;
        interests: string;
        profile_hash: string;
      }
    | undefined;

  if (!row) {
    const def = createDefaultProfile(userId);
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

export function updateProfile(
  userId: string,
  next: Omit<StudentProfile, 'user_id'>
): StudentProfile & { profile_hash: string } {
  const db = getDb();
  const full: StudentProfile = { user_id: userId, ...next };
  const profileHash = computeProfileHash(full);
  const now = new Date().toISOString();

  db.prepare(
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
       updated_at = excluded.updated_at`
  ).run(
    userId,
    JSON.stringify(full.skills),
    full.hours_per_week,
    full.weeks_available,
    full.team_size,
    full.compute,
    full.goal,
    JSON.stringify(full.interests),
    profileHash,
    now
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

export function saveNewIdeaVersion(
  userId: string,
  source: 'own' | 'generated',
  ideaPayload: StoredIdeaPayload,
  verdict: VerdictResult,
  existingIdeaId?: string
): { ideaId: string; version: number; versionId: string; verdict: VerdictResult } {
  const db = getDb();
  const now = new Date().toISOString();
  const ideaId = existingIdeaId || `idea_${crypto.randomUUID().slice(0, 8)}`;

  db.exec('BEGIN');
  try {
    let nextVersion = 1;
    if (existingIdeaId) {
      const ownedIdea = db
        .prepare('SELECT id FROM ideas WHERE id = ? AND user_id = ?')
        .get(existingIdeaId, userId) as { id: string } | undefined;
      if (!ownedIdea) {
        throw new Error('Idea not found or not owned by the authenticated user.');
      }
      const maxRow = db
        .prepare('SELECT COALESCE(MAX(version), 0) AS max_v FROM idea_versions WHERE idea_id = ?')
        .get(existingIdeaId) as { max_v: number };
      nextVersion = (maxRow?.max_v || 0) + 1;
    } else {
      db.prepare(
        'INSERT INTO ideas (id, user_id, title, source, created_at) VALUES (?, ?, ?, ?, ?)'
      ).run(ideaId, userId, ideaPayload.title, source, now);
    }

    const versionId = `ver_${crypto.randomUUID().slice(0, 8)}`;
    const finalizedVerdict: VerdictResult = {
      ...verdict,
      idea_id: ideaId,
      version: nextVersion,
    };

    db.prepare(
      'INSERT INTO idea_versions (id, idea_id, version, text_json, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(versionId, ideaId, nextVersion, JSON.stringify(ideaPayload), now);

    const verdictId = `vrd_${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(
      `INSERT INTO verdicts (id, version_id, run_id, verdict, stability, score, confidence, payload_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      verdictId,
      versionId,
      finalizedVerdict.run_id,
      finalizedVerdict.verdict,
      finalizedVerdict.stability,
      finalizedVerdict.score,
      finalizedVerdict.confidence,
      JSON.stringify(finalizedVerdict),
      now
    );

    const insertDim = db.prepare(
      `INSERT INTO dimension_scores (id, verdict_id, dimension, score, confidence, evidence_json, reason)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    for (const ds of finalizedVerdict.scores) {
      insertDim.run(
        `ds_${crypto.randomUUID().slice(0, 8)}`,
        verdictId,
        ds.dimension,
        ds.score,
        ds.confidence,
        JSON.stringify(ds.evidence_ids),
        ds.reason
      );
    }

    db.exec('COMMIT');
    return { ideaId, version: nextVersion, versionId, verdict: finalizedVerdict };
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function listUserIdeas(userId: string): Array<{
  idea_id: string;
  title: string;
  source: string;
  created_at: string;
  latest_version: number;
  verdict: VerdictResult;
  idea_data: StoredIdeaPayload;
}> {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT i.id AS idea_id, i.title, i.source, i.created_at,
              iv.version AS latest_version, iv.text_json, v.payload_json
       FROM ideas i
       JOIN idea_versions iv ON iv.idea_id = i.id
       JOIN verdicts v ON v.version_id = iv.id
       WHERE i.user_id = ?
         AND iv.version = (SELECT MAX(iv2.version) FROM idea_versions iv2 WHERE iv2.idea_id = i.id)
       ORDER BY i.created_at DESC, iv.version DESC`
    )
    .all(userId) as Array<{
    idea_id: string;
    title: string;
    source: string;
    created_at: string;
    latest_version: number;
    text_json: string;
    payload_json: string;
  }>;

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

export function getIdeaWithVersions(
  userId: string,
  ideaId: string
): {
  idea: { id: string; title: string; source: string; created_at: string };
  versions: Array<{
    version: number;
    created_at: string;
    idea_data: StoredIdeaPayload;
    verdict: VerdictResult;
  }>;
} | null {
  const db = getDb();
  const idea = db
    .prepare('SELECT id, title, source, created_at FROM ideas WHERE id = ? AND user_id = ?')
    .get(ideaId, userId) as
    | { id: string; title: string; source: string; created_at: string }
    | undefined;
  if (!idea) return null;

  const rows = db
    .prepare(
      `SELECT iv.version, iv.created_at, iv.text_json, v.payload_json
       FROM idea_versions iv
       JOIN verdicts v ON v.version_id = iv.id
       WHERE iv.idea_id = ?
       ORDER BY iv.version DESC`
    )
    .all(ideaId) as Array<{
    version: number;
    created_at: string;
    text_json: string;
    payload_json: string;
  }>;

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
