import crypto from 'node:crypto';
import type { StudentProfile } from '../schemas/contracts';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class TtlCache {
  private store = new Map<string, CacheEntry<unknown>>();
  public hits = 0;
  public misses = 0;

  get<T>(key: string): T | null {
    const entry = this.store.get(key);
    if (!entry) {
      this.misses += 1;
      return null;
    }
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      this.misses += 1;
      return null;
    }
    this.hits += 1;
    return entry.value as T;
  }

  set<T>(key: string, value: T, ttlMs = 15 * 60 * 1000): void {
    this.store.set(key, {
      value,
      expiresAt: Date.now() + ttlMs,
    });
  }

  invalidatePrefix(prefix: string): number {
    let removed = 0;
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  clear(): void {
    this.store.clear();
  }

  stats(): { entries: number; hits: number; misses: number; hitRate: number } {
    const total = this.hits + this.misses;
    return {
      entries: this.store.size,
      hits: this.hits,
      misses: this.misses,
      hitRate: total === 0 ? 0 : Math.round((this.hits / total) * 1000) / 1000,
    };
  }
}

export const appCache = new TtlCache();

export function computeProfileHash(profile: Omit<StudentProfile, 'user_id'> | StudentProfile): string {
  const canonical = JSON.stringify({
    skills: [...profile.skills].sort(),
    hours_per_week: profile.hours_per_week,
    weeks_available: profile.weeks_available,
    team_size: profile.team_size,
    compute: profile.compute,
    goal: profile.goal,
    interests: [...profile.interests].sort(),
  });
  return crypto.createHash('sha256').update(canonical).digest('hex').slice(0, 12);
}

export function verdictCacheKey(
  ideaId: string,
  version: number,
  profileHash: string,
  rubricVersion: string
): string {
  return `verdict:${ideaId}:v${version}:${profileHash}:${rubricVersion}`;
}
