import { Op } from 'sequelize';
import { cropSelection, resolveCropName } from '../../shared/crop-catalog.js';
import { decimalString, scaledDecimal } from '../lib/collective-matching.js';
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

export function preparationGroups(items, portions) {
  const groups = new Map();
  for (const item of items) {
    const portion = portions.get(item.portionId);
    const { cropId, varietyId, cropName, unit } = item.snapshot;
    const crop = cropSelection(cropId, varietyId) ?? resolveCropName(cropName);
    const name = crop?.cropName ?? cropName;
    const weightUnit = unit === 'ton' ? 'kg' : unit;
    const key = JSON.stringify([crop?.cropId ?? cropId ?? name, crop?.varietyId ?? varietyId ?? null, weightUnit]);
    const group = groups.get(key) ?? { key, cropName: name, unit: weightUnit, total: 0n, orders: new Map() };
    const quantity = scaledDecimal(item.quantity, 3) * (unit === 'ton' ? 1000n : 1n);
    group.total += quantity;
    group.orders.set(portion.orderId, (group.orders.get(portion.orderId) ?? 0n) + quantity);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => b.orders.size - a.orders.size || a.cropName.localeCompare(b.cropName, 'bn'))
    .map(group => ({ key: group.key, cropName: group.cropName, unit: group.unit, quantity: decimalString(group.total, 3),
      orders: [...group.orders].map(([orderId, quantity]) => ({ orderId, quantity: decimalString(quantity, 3) })) }));
}

// A replacement starts waiting when the farmer receives that portion, even for an older order.
export function rankedWork(portions) {
  const tasks = portions.map(portion => {
    const stage = farmerWorkStage(portion);
    return { stage, portion, since: new Date(stage === 'pending' ? portion.createdAt : portion.updatedAt).getTime() };
  });
  return tasks.filter(t => orderWork[t.stage].group !== 'closed')
    .sort((a, b) => priority.indexOf(a.stage) - priority.indexOf(b.stage) ||
      a.since - b.since || a.portion.id.localeCompare(b.portion.id));
}

export async function farmerOrderBrief(farmerId) {
  const brief = await sequelize.transaction(async transaction => {
    const portions = await models.OrderPortion.findAll({ where: {
      farmerId, status: { [Op.in]: ['pending', 'accepted'] },
      [Op.or]: [{ progress: null }, { progress: { [Op.ne]: 'completed' } }, { receiptConfirmedAt: null }],
    }, attributes: ['id', 'orderId', 'status', 'progress', 'deliveryConfirmedAt', 'receiptConfirmedAt',
      'quantity', 'createdAt', 'updatedAt'], raw: true, transaction });
    const tasks = rankedWork(portions);
    const actions = tasks.filter(task => orderWork[task.stage].group === 'action');
    const waiting = tasks.filter(task => task.stage === 'waiting');
    const [first] = actions;
    const next = actions.find(t => t.portion.orderId !== first.portion.orderId);
    const selected = [first, next, waiting[0]].filter(Boolean);
    const cards = await workCards(selected, transaction);
    function describe(task) {
      if (!task) return null;
      const card = cards.find(c => c.id === task.portion.orderId);
      return { orderId: card.id, cropName: card.cropName, unit: card.unit, quantity: task.portion.quantity,
        stage: task.stage };
    }
    const firstOrder = describe(first);
    if (firstOrder) {
      firstOrder.sameStageCount = new Set(actions.filter(t => t.stage === first.stage).map(t => t.portion.orderId)).size;
      firstOrder.ageMinutes = Math.max(0, Math.floor((Date.now() - first.since) / 60000));
    }
    const prep = new Map(tasks.filter(t => ['accepted', 'preparing'].includes(t.stage))
      .map(t => [t.portion.id, t.portion]));
    const items = prep.size ? await models.OrderItem.findAll({ where: { portionId: [...prep.keys()] },
      attributes: ['portionId', 'quantity', 'snapshot'], order: [['id', 'ASC']], transaction }) : [];
    const waitingOrder = describe(waiting[0]);
    if (waitingOrder) waitingOrder.count = new Set(waiting.map(t => t.portion.orderId)).size;
    return { first: firstOrder, preparation: preparationGroups(items, prep), next: describe(next), waiting: waitingOrder };
  });
  return { ...brief, ...await summarizeFarmerWork(brief) };
}

export async function summarizeFarmerWork({ first, preparation, next, waiting }) {
  if (!first) return { tip: null, curatedByAi: false };
  // Gemini selects from verified Bengali hints. Order data, times, IDs and crop names stay local.
  const hints = [workHint(first.stage)];
  if (preparation.some(g => g.orders.length > 1))
    hints.push('একই ফসলের চালানগুলো একসঙ্গে প্রস্তুত করে অর্ডার অনুযায়ী আলাদা করে রাখুন।');
  if (next?.stage === 'ready_for_collection') hints.push('পরের চালানটি প্রস্তুত আছে। সংগ্রহ হলে অগ্রগতি জানাতে পারবেন।');
  if (waiting) hints.push('যে চালান পৌঁছে দিয়েছেন সেটির প্রাপ্তি ক্রেতা নিশ্চিত করবেন।');
  const indices = hints.length > 1 ? await chooseObservationIndices(hints, 1,
    'কৃষকের পরবর্তী কাজ বুঝতে সবচেয়ে সহায়ক একটি পরামর্শ বেছে নিন।') : null;
  return { tip: hints[indices?.[0] ?? (hints.length > 1 ? 1 : 0)], curatedByAi: Boolean(indices) };
}
