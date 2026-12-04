import { test } from 'node:test';
import assert from 'node:assert/strict';
import { env } from '../src/config/env.js';
import { summarizeFarmerReport } from '../src/services/farmer-insight-summary.js';

test('Gemini receives approved aggregate facts only and may select only existing Bengali sentences', async t => {
  const key = env.gemini.apiKey;
  env.gemini.apiKey = 'test-key';
  t.after(() => { env.gemini.apiKey = key; });
  const report = { unit: 'kg', ownPrice: 876543, crop: 'PRIVATE_CROP', district: 'PRIVATE_DISTRICT',
    demand: { records: 8, people: 4, quantity: 900 }, stock: { records: 6, quantity: 150 },
    recent: { orders: 8, quantity: 120 }, prior: { orders: 5, quantity: 40 }, priceBand: { low: 20, high: 25 } };
  let reply = '[3,0]';
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    assert.doesNotMatch(options.body, /PRIVATE|876543|ownPrice|test-key/);
    return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: reply }] } }] });
  });
  const selected = await summarizeFarmerReport(report);
  assert.equal(selected.curatedByAi, true);
  assert.match(selected.sentences[0], /মাঝামাঝি দর/);
  for (reply of ['["গোপন বার্তা","PRIVATE"]', '[0,0]', '[0,9]', '{}', 'external text']) {
    const result = await summarizeFarmerReport(report);
    assert.equal(result.curatedByAi, false);
    assert.doesNotMatch(result.sentences.join(' '), /[A-Za-z0-9]|গোপন বার্তা/);
  }
  const empty = await summarizeFarmerReport({ unit: 'piece' });
  assert.equal(empty.curatedByAi, false);
  assert.match(empty.sentences[0], /পর্যাপ্ত/);
});
