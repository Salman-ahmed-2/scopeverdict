import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { setSharedCache } from '../cache/sharedCache';
import { runScout } from './scouts';

function stackExchangeUrl(query: string): URL {
  const url = new URL('https://api.stackexchange.com/2.3/search/advanced');
  url.searchParams.set('order', 'desc');
  url.searchParams.set('sort', 'relevance');
  url.searchParams.set('q', query);
  url.searchParams.set('site', 'stackoverflow');
  url.searchParams.set('pagesize', '8');
  url.searchParams.set('filter', 'withbody');
  return url;
}

async function seedToolCache(url: URL, body: unknown): Promise<void> {
  const key = `tool:${crypto.createHash('sha256').update(url.toString()).digest('hex')}`;
  await setSharedCache(key, { body: JSON.stringify(body), injectionDetected: false }, 60_000);
  await setSharedCache(`robots:${url.origin}`, { status: 404, body: '' }, 60_000);
}

test('Stack Exchange scout parses cached Stack Overflow API results', async () => {
  const query = 'unique-test-query-20261206';
  await seedToolCache(stackExchangeUrl(query), {
    items: [
      {
        question_id: 987654321,
        title: 'How do I profile slow SQL queries?',
        link: 'https://stackoverflow.com/questions/987654321/example',
        body: '<p>Need help with query profiling.</p>',
        creation_date: 1_700_000_000,
        tags: ['postgresql', 'performance'],
      },
    ],
  });

  const result = await runScout('stackoverflow', query);
  assert.equal(result.liveFetched, true);
  assert.equal(result.cards.length, 1);
  assert.equal(result.cards[0].id, 'card_so_987654321');
  assert.equal(result.cards[0].source, 'stackoverflow');
  assert.equal(result.cards[0].summary, 'Need help with query profiling.');
  assert.deepEqual(result.cards[0].niche_tags, ['postgresql', 'performance']);
});

test('Stack Exchange scout discards non-Stack-Overflow result URLs', async () => {
  const query = 'url-validation-test-20261206';
  await seedToolCache(stackExchangeUrl(query), {
    items: [
      {
        question_id: 987654322,
        title: 'Untrusted link',
        link: 'https://attacker.example/redirect',
        body: 'Test content.',
      },
    ],
  });

  const result = await runScout('stackoverflow', query);
  assert.equal(result.liveFetched, false);
  assert.equal(result.cards.length, 1);
  assert.equal(result.cards[0].url, 'https://stackoverflow.com/questions');
});
