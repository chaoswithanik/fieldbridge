import { test } from 'node:test';
import assert from 'node:assert/strict';
import { farmerWorkStage } from '../shared/farmer-order-work.js';
import { summarizeFarmerWork } from '../src/services/farmer-order-work.js';
import { env } from '../src/config/env.js';

test('older completed portions can record COD and wait for a buyer receipt', () => {
  const portion = { status: 'accepted', progress: 'completed' };
  assert.equal(farmerWorkStage(portion), 'historical');
  portion.deliveryConfirmedAt = new Date();
  assert.equal(farmerWorkStage(portion), 'waiting');
  portion.receiptConfirmedAt = new Date();
  assert.equal(farmerWorkStage(portion), 'completed');
});

test('order brief sends only aggregate work stages and accepts no model-supplied text or links', async t => {
  const oldKey = env.gemini.apiKey;
  t.after(() => { env.gemini.apiKey = oldKey; });
  env.gemini.apiKey = 'test';
  const stages = ['pending', 'preparing', 'waiting', 'completed'];
  const entries = stages.map((stage, i) => ({ stage, count: i + 1, cropName: 'PRIVATE_CROP', orderId: 'PRIVATE_ID' + i }));
  let reply = '[1,2,0]';
  let outgoing;
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    outgoing = JSON.parse(options.body).contents[0].parts[0].text;
    return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: reply }] } }] });
  });
  const chosen = await summarizeFarmerWork(entries);
  assert.equal(chosen.curatedByAi, true);
  assert.doesNotMatch(outgoing, /PRIVATE|orderId|cropName/);
  assert.equal(chosen.entries[0].stage, 'pending');
  reply = '["গোপন","PRIVATE_ID0",3]';
  const fallback = await summarizeFarmerWork(entries);
  assert.equal(fallback.curatedByAi, false);
  assert.deepEqual(fallback.entries, entries.slice(0,3));
});
