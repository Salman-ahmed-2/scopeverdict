import crypto from 'node:crypto';
import { sanitizeExternalText } from '../m5/toolLayer';
import { fetchThroughConfiguredToolService } from '../m5/toolServiceClient';
import type { IdeaCard } from '../schemas/contracts';

export type ScoutSource = 'hackernews' | 'github' | 'stackoverflow' | 'ycombinator';

export interface ScoutResult {
  source: ScoutSource;
  liveFetched: boolean;
  cards: IdeaCard[];
  warnings: string[];
}

function isStackOverflowQuestionUrl(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl);
    return url.protocol === 'https:' && url.hostname === 'stackoverflow.com';
  } catch {
    return false;
  }
}

export async function runScout(source: ScoutSource, query: string): Promise<ScoutResult> {
  const cleanQuery = query.trim() || 'developer tools';
  const today = new Date().toISOString().slice(0, 10);
  const warnings: string[] = [];

  if (source === 'hackernews') {
    const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(cleanQuery)}&tags=story&hitsPerPage=8`;
    const res = await fetchThroughConfiguredToolService(url);
    if (res.ok && res.status === 200) {
      try {
        const parsed = JSON.parse(res.body) as {
          hits?: Array<{
            objectID: string;
            title?: string;
            url?: string;
            story_text?: string;
            created_at?: string;
            points?: number;
          }>;
        };
        const cards: IdeaCard[] = (parsed.hits || [])
          .filter((h) => h.title)
          .map((h) => {
            const title = sanitizeExternalText(h.title || '').sanitized;
            const summary = sanitizeExternalText(h.story_text || title).sanitized;
            const id = `card_hn_${h.objectID}`;
            return {
              id,
              name: title.slice(0, 80),
              summary: summary.slice(0, 180),
              problem: `Community thread discussing ${title}`,
              customer: 'Software builders and technical founders',
              niche_tags: [cleanQuery.toLowerCase().split(/\s+/)[0] || 'devtools'],
              stage: 'launched',
              funding_usd: 0,
              source: 'hackernews',
              url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
              published_at: (h.created_at || today).slice(0, 10),
              fetched_at: today,
              text: `${title}. ${summary}`,
            };
          });
        if (cards.length > 0) {
          return { source, liveFetched: true, cards, warnings };
        }
      } catch {
        warnings.push('HN Algolia JSON parse error; falling back to local snapshot.');
      }
    } else {
      warnings.push(`HN live fetch unavailable (${res.ok ? res.status : res.error}); using curated snapshot.`);
    }
  }

  if (source === 'github') {
    const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(cleanQuery)}&sort=stars&per_page=8`;
    const headers: Record<string, string> = {};
    if (process.env.GITHUB_TOKEN) {
      headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    }
    const res = await fetchThroughConfiguredToolService(url, { headers });
    if (res.ok && res.status === 200) {
      try {
        const parsed = JSON.parse(res.body) as {
          items?: Array<{
            id: number;
            full_name: string;
            description?: string;
            html_url: string;
            created_at?: string;
            topics?: string[];
          }>;
        };
        const cards: IdeaCard[] = (parsed.items || []).map((repo) => {
          const desc = sanitizeExternalText(repo.description || repo.full_name).sanitized;
          return {
            id: `card_gh_${repo.id}`,
            name: repo.full_name,
            summary: desc.slice(0, 180),
            problem: `Open-source repository addressing ${desc.slice(0, 120)}`,
            customer: 'Developers and engineering teams',
            niche_tags: (repo.topics && repo.topics.length > 0 ? repo.topics.slice(0, 2) : ['devtools']).map((t) =>
              t.toLowerCase()
            ),
            stage: 'opensource',
            funding_usd: 0,
            source: 'github',
            url: repo.html_url,
            published_at: (repo.created_at || today).slice(0, 10),
            fetched_at: today,
            text: `${repo.full_name}: ${desc}`,
          };
        });
        if (cards.length > 0) {
          return { source, liveFetched: true, cards, warnings };
        }
      } catch {
        warnings.push('GitHub JSON parse error; falling back to local snapshot.');
      }
    } else {
      warnings.push(`GitHub live fetch unavailable (${res.ok ? res.status : res.error}); using curated snapshot.`);
    }
  }

  if (source === 'stackoverflow') {
    const url = new URL('https://api.stackexchange.com/2.3/search/advanced');
    url.searchParams.set('order', 'desc');
    url.searchParams.set('sort', 'relevance');
    url.searchParams.set('q', cleanQuery);
    url.searchParams.set('site', 'stackoverflow');
    url.searchParams.set('pagesize', '8');
    url.searchParams.set('filter', 'withbody');
    const res = await fetchThroughConfiguredToolService(url.toString());
    if (res.ok && res.status === 200) {
      let parsed: {
        items?: Array<{
          question_id: number;
          title?: string;
          link: string;
          body?: string;
          creation_date?: number;
          tags?: string[];
        }>;
      };
      try {
        parsed = JSON.parse(res.body) as typeof parsed;
      } catch {
        warnings.push('Stack Exchange API JSON parse error; falling back to local snapshot.');
        parsed = {};
      }
      const items = Array.isArray(parsed.items) ? parsed.items : [];
      const cards: IdeaCard[] = items
        .filter(
          (item) =>
            item !== null &&
            typeof item === 'object' &&
            Number.isSafeInteger(item.question_id) &&
            typeof item.link === 'string' &&
            isStackOverflowQuestionUrl(item.link)
        )
        .map((item) => {
          const title = sanitizeExternalText(item.title || 'Stack Overflow question').sanitized;
          const summary = sanitizeExternalText(item.body || title).sanitized;
          const createdAt = new Date((item.creation_date || 0) * 1000);
          const publishedAt =
            Number.isFinite(item.creation_date) &&
            item.creation_date &&
            !Number.isNaN(createdAt.getTime())
              ? createdAt.toISOString().slice(0, 10)
              : today;
          const tags = (item.tags || [])
            .filter((tag): tag is string => typeof tag === 'string')
            .slice(0, 3)
            .map((tag) => tag.toLowerCase());
          return {
            id: `card_so_${item.question_id}`,
            name: title.slice(0, 80),
            summary: summary.slice(0, 180),
            problem: `Developer question discussing ${title}`,
            customer: 'Software developers and engineering teams',
            niche_tags: tags.length
              ? tags
              : [cleanQuery.toLowerCase().split(/\s+/)[0] || 'devtools'],
            stage: 'question',
            funding_usd: 0,
            source: 'stackoverflow',
            url: item.link,
            published_at: publishedAt,
            fetched_at: today,
            text: `${title}. ${summary}`,
          };
        });
      if (cards.length > 0) {
        return { source, liveFetched: true, cards, warnings };
      }
    } else {
      warnings.push(
        `Stack Exchange live fetch unavailable (${res.ok ? res.status : res.error}); using curated snapshot.`
      );
    }
  }

  // Deterministic offline snapshot fallback (never fabricates live fetch claim)
  const slug = crypto.createHash('md5').update(`${source}:${cleanQuery}`).digest('hex').slice(0, 6);
  const snapshotCards: IdeaCard[] = [
    {
      id: `card_${source.slice(0, 2)}_${slug}_1`,
      name: `${cleanQuery} Diagnostics Snapshot`,
      summary: `Offline snapshot record for ${cleanQuery} workflows captured from ${source}.`,
      problem: `Manual configuration and slow feedback loops in ${cleanQuery}.`,
      customer: 'Students and indie developers',
      niche_tags: [cleanQuery.toLowerCase().split(/\s+/)[0] || 'devtools'],
      stage: 'launched',
      funding_usd: 0,
      source,
      url:
        source === 'ycombinator'
          ? 'https://www.ycombinator.com/companies'
          : source === 'github'
            ? 'https://github.com/explore'
            : source === 'stackoverflow'
              ? 'https://stackoverflow.com/questions'
            : 'https://news.ycombinator.com',
      published_at: today,
      fetched_at: today,
      text: `Curated snapshot for ${cleanQuery} from ${source}. Developers report friction debugging config drift.`,
    },
  ];
  return { source, liveFetched: false, cards: snapshotCards, warnings };
}
