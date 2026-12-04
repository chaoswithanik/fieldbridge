import { test } from 'node:test';
import assert from 'node:assert/strict';
import { farmerWorkStage } from '../shared/farmer-order-work.js';
import { rankedWork, preparationGroups, summarizeFarmerWork } from '../src/services/farmer-order-work.js';
import { env } from '../src/config/env.js';

test('older completed portions can record COD and wait for a buyer receipt', () => {
  const portion = { status: 'accepted', progress: 'completed' };
  assert.equal(farmerWorkStage(portion), 'historical');
  portion.deliveryConfirmedAt = new Date();
  assert.equal(farmerWorkStage(portion), 'waiting');
  portion.receiptConfirmedAt = new Date();
  assert.equal(farmerWorkStage(portion), 'completed');
});

test('first unanswered portion is the oldest even when a newer replacement belongs to an older order', () => {
  const rows = [
    { id: 'a', orderId: 'old-order', status: 'pending', createdAt: '2026-12-04' },
    { id: 'b', orderId: 'new-order', status: 'pending', createdAt: '2026-12-03' },
    { id: 'c', status: 'accepted', progress: 'preparing', updatedAt: '2026-12-01' },
    { id: 'd', status: 'rejected' },
  ];
  assert.deepEqual(rankedWork(rows).map(t => t.portion.id), ['b', 'a', 'c']);
});

test('preparation totals use item varieties, compatible units and distinct orders', () => {
  const portions = new Map([['p1', { orderId: 'a' }], ['p2', { orderId: 'b' }]]);
  const item = (portionId, quantity, unit, varietyId = 'red') => ({ portionId, quantity,
    snapshot: { cropId: 'potato', cropName: 'আলু', varietyId, unit } });
  const totals = preparationGroups([item('p1', '30', 'kg'), item('p1', '10', 'kg'),
    item('p2', '0.060', 'ton'), item('p2', '3', 'piece'), item('p1', '9', 'kg', 'white')], portions);
  assert.equal(totals.length, 3);
  assert.equal(totals[0].cropName, 'লাল আলু');
  assert.equal(totals[0].quantity, '100.000');
  assert.deepEqual(totals[0].orders, [{ orderId: 'a', quantity: '40.000' }, { orderId: 'b', quantity: '60.000' }]);
});

test('order brief sends only approved Bengali hints and never renders arbitrary Gemini text', async t => {
  const oldKey = env.gemini.apiKey;
  t.after(() => { env.gemini.apiKey = oldKey; });
  env.gemini.apiKey = 'test';
  const brief = { first: { stage: 'pending', cropName: 'PRIVATE_CROP', orderId: 'PRIVATE_ID', quantity: '427' },
    preparation: [{ orders: [{}, {}] }], waiting: null };
  let reply = '[1]';
  let outgoing;
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    outgoing = JSON.parse(options.body).contents[0].parts[0].text;
    return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: reply }] } }] });
  });
  const chosen = await summarizeFarmerWork(brief);
  assert.equal(chosen.curatedByAi, true);
  assert.match(chosen.tip, /একসঙ্গে/);
  assert.doesNotMatch(outgoing, /PRIVATE|orderId|cropName|427/);
  reply = '["PRIVATE_TEXT"]';
  const fallback = await summarizeFarmerWork(brief);
  assert.equal(fallback.curatedByAi, false);
  assert.doesNotMatch(fallback.tip, /PRIVATE/);
});
