import { models } from '../models/index.js';
import { sequelize } from '../config/database.js';
import { privatePage } from '../lib/order-validation.js';
import { AppError } from '../lib/errors.js';
import { farmerWorkStage, orderWork, orderWorkFilters, workHint } from '../../shared/farmer-order-work.js';
import { chooseObservationIndices } from './farmer-insight-summary.js';

const priority = Object.keys(orderWork);

async function workIndex(farmerId, transaction) {
  const portions = await models.OrderPortion.findAll({
    where: { farmerId }, transaction, raw: true,
    attributes: ['id', 'orderId', 'status', 'progress', 'deliveryConfirmedAt', 'receiptConfirmedAt',
      'quantity', 'totalCost', 'version', 'createdAt'],
    order: [['createdAt', 'DESC'], ['id', 'ASC']],
  });
  const orders = new Map();
  for (const portion of portions) {
    const stage = farmerWorkStage(portion);
    const previous = orders.get(portion.orderId);
    if (!previous || priority.indexOf(stage) < priority.indexOf(previous.stage))
      orders.set(portion.orderId, { stage, portion });
  }
  return [...orders.values()].sort((a, b) => priority.indexOf(a.stage) - priority.indexOf(b.stage)
    || b.portion.createdAt - a.portion.createdAt || a.portion.id.localeCompare(b.portion.id));
}

async function workCards(tasks, transaction) {
  if (!tasks.length) return [];
  const rows = await models.Order.findAll({ where: { id: tasks.map(t => t.portion.orderId) },
    attributes: ['id', 'snapshot', 'createdAt'], transaction });
  const byId = new Map(rows.map(row => [row.id, row]));
  return tasks.map(({ stage, portion }) => {
    const order = byId.get(portion.orderId);
    return { id: order.id, cropName: order.snapshot.cropName, unit: order.snapshot.unit,
      createdAt: order.createdAt, stage, portion: { id: portion.id, quantity: portion.quantity,
        totalCost: portion.totalCost, version: portion.version } };
  });
}

export async function listFarmerWork(farmerId, { filter = 'all', ...query }) {
  const page = privatePage(query);
  if (typeof filter !== 'string' || !Object.hasOwn(orderWorkFilters, filter)) throw new AppError(422, 'অর্ডারের ফিল্টার সঠিক নয়।');
  return sequelize.transaction(async transaction => {
    const tasks = await workIndex(farmerId, transaction);
    const counts = { all: tasks.length, action: 0, waiting: 0, closed: 0 };
    for (const { stage } of tasks) counts[orderWork[stage].group]++;
    const filtered = filter === 'all' ? tasks : tasks.filter(t => orderWork[t.stage].group === filter);
    const orders = await workCards(filtered.slice((page - 1) * 12, page * 12), transaction);
    return { orders, counts, page, pages: Math.max(1, Math.ceil(filtered.length / 12)) };
  });
}

export async function farmerOrderBrief(farmerId) {
  const facts = await sequelize.transaction(async transaction => {
    const tasks = await workIndex(farmerId, transaction);
    const stages = new Map();
    for (const task of tasks) {
      if (!stages.has(task.stage)) stages.set(task.stage, { task, count: 0 });
      stages.get(task.stage).count++;
    }
    const cards = await workCards([...stages.values()].map(s => s.task), transaction);
    return cards.map(card => ({ stage: card.stage, orderId: card.id, cropName: card.cropName,
      count: stages.get(card.stage).count }));
  });
  return summarizeFarmerWork(facts);
}

export async function summarizeFarmerWork(facts) {
  const active = facts.filter(f => orderWork[f.stage].group !== 'closed');
  const candidates = active.length ? active : facts;
  const count = Math.min(3, candidates.length);
  // Only controlled stage descriptions and counts go to Gemini. Links and crop labels stay local.
  const observations = candidates.map(f => orderWork[f.stage].label + ' · ' + f.count.toLocaleString('bn-BD') +
    'টি অর্ডার। ' + workHint(f.stage));
  const indices = count > 1 && active.length ? await chooseObservationIndices(observations, count,
    'কৃষককে আগে কী করতে হবে জানাতে অগ্রাধিকার অনুযায়ী কাজ বেছে নিন। নতুন অর্ডারের উত্তর আগে রাখুন।') : null;
  let selected = indices ? indices.map(i => candidates[i]) : candidates.slice(0, count);
  if (candidates[0]?.stage === 'pending')
    selected = [candidates[0], ...selected.filter(f => f.stage !== 'pending')].slice(0, count);
  return { entries: selected, curatedByAi: Boolean(indices) };
}
