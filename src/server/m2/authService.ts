import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { getDb } from '../db/database';
import { computeProfileHash } from '../cache/cache';
import type { StudentProfile } from '../schemas/contracts';

export function resolveSessionSecret(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.SESSION_SECRET?.trim();
  if (env.NODE_ENV === 'production') {
    if (!configured) {
      throw new Error('SESSION_SECRET must be configured in production.');
    }
    if (Buffer.byteLength(configured, 'utf8') < 32) {
      throw new Error('SESSION_SECRET must be at least 32 bytes in production.');
    }
  }
  return configured || crypto.randomBytes(32).toString('hex');
}

const SESSION_SECRET = resolveSessionSecret();

export interface AuthUser {
  id: string;
  email: string;
  name: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function signToken(user: AuthUser): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: user.id,
      email: user.email,
      name: user.name,
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyToken(token: string): AuthUser | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub: string;
      email: string;
      name: string;
      exp: number;
    };
    if (!parsed.sub || Date.now() > parsed.exp) return null;
    return { id: parsed.sub, email: parsed.email, name: parsed.name };
  } catch {
    return null;
  }
}

export async function createDefaultProfile(userId: string): Promise<StudentProfile> {
  const db = getDb();
  const profile: StudentProfile = {
    user_id: userId,
    skills: ['python', 'typescript', 'react', 'docker'],
    hours_per_week: 12,
    weeks_available: 12,
    team_size: 2,
    compute: 'laptop',
    goal: 'portfolio',
    interests: ['devtools', 'ai-infra', 'edtech'],
  };
  const hash = computeProfileHash(profile);
  const now = new Date().toISOString();
  await db.query(
    `INSERT INTO profiles (user_id, skills, hours_per_week, weeks_available, team_size, compute, goal, interests, profile_hash, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO NOTHING`,
    [
      userId,
      JSON.stringify(profile.skills),
      profile.hours_per_week,
      profile.weeks_available,
      profile.team_size,
      profile.compute,
      profile.goal,
      JSON.stringify(profile.interests),
      hash,
      now,
    ]
  );
  return profile;
}

export async function registerUser(
  email: string,
  password: string,
  name?: string
): Promise<{ ok: true; token: string; user: AuthUser } | { ok: false; status: number; error: string }> {
  const cleanEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { ok: false, status: 400, error: 'Please provide a valid email address.' };
  }
  if (password.length < 6) {
    return { ok: false, status: 400, error: 'Password must be at least 6 characters.' };
  }
  const db = getDb();
  const existing = (await db.query<{ id: string }>(
    'SELECT id FROM users WHERE email = ?',
    [cleanEmail]
  )).rows[0];
  if (existing) {
    return { ok: false, status: 409, error: 'An account with this email already exists.' };
  }

  const user: AuthUser = {
    id: `u_${crypto.randomUUID().slice(0, 8)}`,
    email: cleanEmail,
    name: (name && name.trim()) || cleanEmail.split('@')[0],
  };
  const hash = hashPassword(password);
  const now = new Date().toISOString();

  try {
    await db.transaction(async () => {
      await db.query(
        'INSERT INTO users (id, email, name, hash, created_at) VALUES (?, ?, ?, ?, ?)',
        [user.id, user.email, user.name, hash, now]
      );
      await createDefaultProfile(user.id);
    });
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === '23505'
    ) {
      return { ok: false, status: 409, error: 'An account with this email already exists.' };
    }
    throw error;
  }
  return { ok: true, token: signToken(user), user };
}

export async function loginUser(
  email: string,
  password: string
): Promise<{ ok: true; token: string; user: AuthUser } | { ok: false; status: number; error: string }> {
  const cleanEmail = email.trim().toLowerCase();
  const db = getDb();
  const row = (await db.query<{ id: string; email: string; name: string; hash: string }>(
    'SELECT id, email, name, hash FROM users WHERE email = ?',
    [cleanEmail]
  )).rows[0];

  if (!row || !row.hash || !verifyPassword(password, row.hash)) {
    return { ok: false, status: 401, error: 'Invalid email or password.' };
  }

  const user: AuthUser = { id: row.id, email: row.email, name: row.name };
  return { ok: true, token: signToken(user), user };
}

export async function getOrCreateDemoSession(): Promise<{ token: string; user: AuthUser }> {
  const db = getDb();
  const demoEmail = 'student@nuces.edu.pk';
  const demoName = 'Salman';
  let row = (await db.query<AuthUser>(
    'SELECT id, email, name FROM users WHERE email = ?',
    [demoEmail]
  )).rows[0];

  if (!row) {
    const id = 'u_demo_01';
    const now = new Date().toISOString();
    // Demo account signs in exclusively via the explicit demo session route (empty hash cannot match password login)
    await db.query(
      'INSERT INTO users (id, email, name, hash, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING',
      [id, demoEmail, demoName, '', now]
    );
    row = (await db.query<AuthUser>(
      'SELECT id, email, name FROM users WHERE email = ?',
      [demoEmail]
    )).rows[0];
    if (!row) throw new Error('Failed to create or load the demo user.');
    await createDefaultProfile(row.id);
  } else if (row.name !== demoName) {
    await db.query('UPDATE users SET name = ? WHERE id = ?', [demoName, row.id]);
    row = { ...row, name: demoName };
  }

  return { token: signToken(row), user: row };
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  const queryToken = typeof req.query.token === 'string' ? req.query.token : undefined;
  const rawToken =
    authHeader && authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : queryToken;

  if (!rawToken) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const user = verifyToken(rawToken);
  if (!user) {
    res.status(401).json({ error: 'Invalid or expired session token.' });
    return;
  }
  req.user = user;
  next();
}
