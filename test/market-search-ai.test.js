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

test('a named crop and district resolve exactly without model-supplied defaults', async t => {
  const fetch = stubGemini(t, {});
  for (const text of ['rongpur e alu', 'RANGPUR e Alu ache?', 'রংপুরে আলু', 'potato in Rangpur']) {
    assert.deepEqual(await interpretMarketSearch(text, false), { q: 'আলু', district: 'রংপুর' });
  }
  assert.deepEqual(await interpretMarketSearch('লাল আলু রংপুরে', true), { q: 'লাল আলু', district: 'রংপুর' });
  assert.equal(fetch.mock.callCount(), 0);
});

test('normalizes a Banglish request and caches the validated filters', async t => {
  const fetch = stubGemini(t, {
    q: { value: 'আলু', source: 'alu' }, district: { value: 'Bogra', source: 'boguray' },
    unit: { value: 'kg', source: 'keji' }, minQuantity: { value: '৫০', source: 'ontoto 50' },
  });
  const text = 'boguray ontoto 50 keji alu';
  const expected = { q: 'আলু', district: 'বগুড়া', unit: 'kg', minQuantity: '50' };
  assert.deepEqual(await interpretMarketSearch(text, false), expected);
  assert.deepEqual(await interpretMarketSearch('BOGURAY  ontoto ৫০ keji alu', false), expected);
  assert.equal(fetch.mock.callCount(), 1);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.ok(url.startsWith('https://generativelanguage.googleapis.com/'));
  assert.equal(options.headers['x-goog-api-key'], 'local-test-key');
  assert.deepEqual(JSON.parse(options.body).contents, [{ role: 'user', parts: [{ text }] }]);
});

test('recognizes vutta and explicit stock requests without a model guess', async t => {
  const fetch = stubGemini(t, {});
  assert.deepEqual(await interpretMarketSearch('vutta', false), { q: 'ভুট্টা' });
  for (const [phrase, crop] of [['10 kg vutta lagbe', 'ভুট্টা'], ['১০ কেজি শসা লাগবে', 'শসা']]) {
    assert.deepEqual(await interpretMarketSearch(phrase, false), { q: crop, unit: 'kg', minQuantity: '10' });
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test('understands the reported quantity range every time, with both endpoints inclusive', async t => {
  const fetch = stubGemini(t, {});
  for (const text of [
    'amar 30 - 50 kg alu dorkar', 'amar 30 - 50 kg alu dorkar',
    'আমার ৩০–৫০ কেজি আলু দরকার', 'alu 30kg to 50kg chai',
    'আমার আলু ৩০ থেকে ৫০ কেজি লাগবে',
  ]) {
    assert.deepEqual(await interpretMarketSearch(text, false), { q: 'আলু', unit: 'kg', minQuantity: '30', maxQuantity: '50' });
  }
  assert.deepEqual(await interpretMarketSearch('rongpur e 0.025-0.05 ton vutta lagbe', false), {
    q: 'ভুট্টা', district: 'রংপুর', unit: 'ton', minQuantity: '0.025', maxQuantity: '0.05',
  });
  await assert.rejects(interpretMarketSearch('amar 50-30 kg alu dorkar', false), { status: 422 });
  assert.equal(fetch.mock.callCount(), 0);
});

test('price queries keep marketplace access restrictions even after an authorized cache hit', async t => {
  stubGemini(t, { q: { value: 'আলু', source: 'আলু' }, unit: { value: 'kg', source: 'কেজি' },
    maxPrice: { value: '40', source: 'সর্বোচ্চ ৪০ টাকায়' } });
  const query = 'আলু কেজি সর্বোচ্চ ৪০ টাকায়';
  assert.equal((await interpretMarketSearch(query, true)).maxPrice, '40');
  await assert.rejects(interpretMarketSearch(query, false), { status: 403 });
});

test('rejects unsupported, ambiguous and invalid filters without broadening the search', async t => {
  for (const [text, filters] of [
    ['অস্পষ্ট খোঁজ', {}], ['page 2', { page: '2' }], ['ফসল unknown', { q: 'unknown' }],
    ['from unknown', { district: 'unknown' }], ['in Shibganj', { upazila: 'Shibganj' }],
    ['at least 2', { minQuantity: '2' }], ['kg 5 to 1', { unit: 'kg', minQuantity: '5', maxQuantity: '1' }],
  ]) {
    const output = Object.fromEntries(Object.entries(filters).map(([key, value]) => [key, { value, source: value }]));
    const stub = stubGemini(t, output);
    await assert.rejects(interpretMarketSearch(text, false), { status: 422 });
    stub.mock.restore();
  }
});

test('recovers an omitted crop and drops made-up limits from a model response', async t => {
  stubGemini(t, {
    district: { value: 'Rangpur', source: 'rongpur' },
    unit: { value: 'kg', source: 'alu' },
    minQuantity: { value: '50', source: 'alu' },
    maxQuantity: { value: '100', source: '100 keji' },
    availableFrom: { value: '2026-12-04', source: 'আগামীকাল' },
  });
  assert.deepEqual(await interpretMarketSearch('rongpur er alu kothay pabo', true), { district: 'রংপুর', q: 'আলু' });
});

test('keeps the stated minimum without accepting an invented upper bound', async t => {
  stubGemini(t, {
    q: { value: 'টমেটো', source: 'aloo' },
    unit: { value: 'kg', source: 'kg' },
    minQuantity: { value: '50', source: '50kg' },
    maxQuantity: { value: '100', source: '50kg' },
  });
  assert.deepEqual(await interpretMarketSearch('at least 50kg aloo', false), { q: 'আলু', unit: 'kg', minQuantity: '50' });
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

test('rechecks an unclear interpretation once using the original search and the same validation', async t => {
  const text = '50 kg alu pawa jay ki';
  const fetch = stubGemini(t, {
    q: { value: 'আলু', source: 'alu' }, minQuantity: { value: '50', source: '50 kg' },
    unit: { value: 'kg', source: 'kg' }, maxQuantity: { value: '100', source: '100 kg' },
  });
  fetch.mock.mockImplementationOnce(() => Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{}' }] } }] }));
  const retry = t.mock.fn();
  assert.deepEqual(await interpretMarketSearch(text, false, retry), { q: 'আলু', minQuantity: '50', unit: 'kg' });
  assert.equal(retry.mock.callCount(), 1);
  assert.equal(fetch.mock.callCount(), 2);
  assert.equal(JSON.parse(fetch.mock.calls[1].arguments[1].body).contents[0].parts[0].text, text);
});

test('a failed interpretation and a truncated retry share one retry budget', async t => {
  const fetch = stubGemini(t, {});
  fetch.mock.mockImplementationOnce(() => Response.json({ candidates: [{ finishReason: 'MAX_TOKENS' }] }), 1);
  await assert.rejects(interpretMarketSearch('অস্পষ্ট বাক্যের পরীক্ষা', false), { status: 503 });
  assert.equal(fetch.mock.callCount(), 2);
});

test('retries truncated output once and reports repeated truncation as a service error', async t => {
  const truncated = () => Response.json({ candidates: [{ finishReason: 'MAX_TOKENS' }] });
  const fetch = stubGemini(t, { q: { value: 'আলু', source: 'alu' } });
  fetch.mock.mockImplementationOnce(truncated);
  assert.deepEqual(await interpretMarketSearch('alu ki paoa jabe', false), { q: 'আলু' });
  assert.deepEqual(fetch.mock.calls.map(call =>
    JSON.parse(call.arguments[1].body).generationConfig.maxOutputTokens), [1024, 2048]);
  fetch.mock.mockImplementation(truncated);
  await assert.rejects(interpretMarketSearch('vutta ki paoa jabe', false), { status: 503 });
  assert.equal(fetch.mock.callCount(), 4);
});
