import assert from 'node:assert/strict';
import test from 'node:test';
import { runScout } from './scouts';

test('Stack Exchange scout fetches and sanitizes Stack Overflow API results', async () => {
  const originalFetch = globalThis.fetch;
  let requestedUrl: URL | undefined;
  globalThis.fetch = async (input) => {
    requestedUrl = new URL(String(input));
    return new Response(
      JSON.stringify({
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
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  try {
    const result = await runScout('stackoverflow', 'unique-test-query-20261206');
    assert.ok(requestedUrl);
    assert.equal(requestedUrl.hostname, 'api.stackexchange.com');
    assert.equal(requestedUrl.searchParams.get('site'), 'stackoverflow');
    assert.equal(result.liveFetched, true);
    assert.equal(result.cards.length, 1);
    assert.equal(result.cards[0].id, 'card_so_987654321');
    assert.equal(result.cards[0].source, 'stackoverflow');
    assert.equal(result.cards[0].summary, 'Need help with query profiling.');
    assert.deepEqual(result.cards[0].niche_tags, ['postgresql', 'performance']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Stack Exchange scout discards non-Stack-Overflow result URLs', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        items: [
          {
            question_id: 987654322,
            title: 'Untrusted link',
            link: 'https://attacker.example/redirect',
            body: 'Test content.',
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );

  try {
    const result = await runScout('stackoverflow', 'url-validation-test-20261206');
    assert.equal(result.liveFetched, false);
    assert.equal(result.cards.length, 1);
    assert.equal(result.cards[0].url, 'https://stackoverflow.com/questions');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
