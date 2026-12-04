import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.GEMINI_API_KEY = 'local-test-key';
const { interpretMarketSearch } = await import('../src/services/market-search-ai.js');
const { env } = await import('../src/config/env.js');

function stubGemini(t, filters) {
  return t.mock.method(globalThis, 'fetch', async () => Response.json({
    candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(filters) }] } }],
  }));
}

test('normalizes a Banglish request and caches the validated filters', async t => {
  const fetch = stubGemini(t, { q: 'আলু', district: 'Bogra', unit: 'kg', minQuantity: '৫০' });
  const text = 'boguray ontoto 50 keji alu';
  const expected = { q: 'আলু', district: 'বগুড়া', unit: 'kg', minQuantity: '50' };
  assert.deepEqual(await interpretMarketSearch(text, false), expected);
  assert.deepEqual(await interpretMarketSearch(text, false), expected);
  assert.equal(fetch.mock.callCount(), 1);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.ok(url.startsWith('https://generativelanguage.googleapis.com/'));
  assert.equal(options.headers['x-goog-api-key'], 'local-test-key');
  assert.deepEqual(JSON.parse(options.body).contents, [{ role: 'user', parts: [{ text }] }]);
});

test('price queries keep marketplace access restrictions even after an authorized cache hit', async t => {
  stubGemini(t, { q: 'আলু', unit: 'kg', maxPrice: '40' });
  const query = 'আলু কেজি সর্বোচ্চ ৪০ টাকায়';
  assert.equal((await interpretMarketSearch(query, true)).maxPrice, '40');
  await assert.rejects(interpretMarketSearch(query, false), { status: 403 });
});

test('rejects unsupported, ambiguous and invalid filters without broadening the search', async t => {
  for (const filters of [{}, { page: '2' }, { q: 'unknown' }, { district: 'unknown' },
    { upazila: 'Shibganj' }, { minQuantity: '2' }, { unit: 'kg', minQuantity: '5', maxQuantity: '1' }]) {
    const stub = stubGemini(t, filters);
    await assert.rejects(interpretMarketSearch('অস্পষ্ট খোঁজ', false), { status: 422 });
    stub.mock.restore();
  }
});

test('invalid text and a missing key do not call the provider', async t => {
  const stub = stubGemini(t, {});
  for (const text of [undefined, {}, ' ', '১'.repeat(101)])
    await assert.rejects(interpretMarketSearch(text, false), { status: 422 });
  const saved = env.gemini.apiKey;
  try {
    env.gemini.apiKey = '';
    await assert.rejects(interpretMarketSearch('টমেটো', false), { status: 503 });
  } finally {
    env.gemini.apiKey = saved;
  }
  assert.equal(stub.mock.callCount(), 0);
});

test('handles provider quota and network errors', async t => {
  const stub = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 429 }));
  await assert.rejects(interpretMarketSearch('কোটার পরীক্ষা', false), { status: 429 });
  stub.mock.mockImplementation(async () => { throw new Error('network error'); });
  await assert.rejects(interpretMarketSearch('সেবার পরীক্ষা', false), { status: 503 });
});
