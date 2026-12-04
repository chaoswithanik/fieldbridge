// Seed outstanding orders with their own reserved stock. The quantities already
// offered on the marketplace remain available for the matching walkthrough.
import { randomInt, randomUUID } from 'node:crypto';
import { Op } from 'sequelize';
import { models } from '../../src/models/index.js';
import { decimalString, scaledDecimal } from '../../src/lib/collective-matching.js';
import { orderItemSnapshot } from '../../src/services/orders.js';

const hour = 3600000;
const workflows = [
  ['pending', 'pending', 'accepted', 'preparing', 'preparing', 'ready_for_collection', 'waiting'],
  ['preparing', 'ready_for_collection', 'collected', 'collected', 'waiting', 'received'],
  ['waiting', 'received', 'waiting', 'pending', 'ready_for_collection'],
  ['accepted', 'preparing', 'preparing', 'ready_for_collection', 'pending', 'collected'],
];

async function demoAccounts(examples, role, transaction) {
  const profile = role === 'farmer' ? 'farmerProfile' : 'buyerProfile';
  const rows = await models.User.findAll({
    where: { role, blocked: false, email: examples.map(e => e.key + '@fieldbridge.example') },
    include: [{ association: profile, required: true, ...(role === 'buyer' && { where: { status: 'approved' } }) }],
    transaction,
  });
  return examples.map((example, i) => {
    const phone = '0170009' + String((role === 'farmer' ? 11 : 21) + i).padStart(4, '0');
    return rows.find(row => row.email === example.key + '@fieldbridge.example' &&
      (example.id ? row.id === example.id : row.phone === phone));
  }).filter(Boolean);
}

export async function seedOrderWork(transaction, farmerExamples, buyerExamples, expanded) {
  const farmers = await demoAccounts(farmerExamples, 'farmer', transaction);
  const buyers = await demoAccounts(buyerExamples, 'buyer', transaction);
  if (!buyers.length) return 0;
  const orders = [], portions = [], items = [];
  const reserved = new Map();
  const now = Date.now();

  for (const [i, farmer] of farmers.entries()) {
    const farm = farmer.farmerProfile;
    const candidates = await models.CropListing.findAll({
      where: { farmerId: farmer.id, status: 'active', hiddenByAdmin: false, quantity: { [Op.gt]: 0 } },
      order: [['id', 'ASC']], transaction, lock: transaction.LOCK.UPDATE,
    });
    const lots = candidates.filter(lot => [farm.farmName, 'undefined'].some(name =>
      lot.description === name + ' থেকে বাছাই করা ' + lot.cropName + '। সংগ্রহের আগে সময় জানিয়ে দিন।'));
    if (!lots.length) continue;
    const workload = expanded
      ? (i % 4 === 1 ? randomInt(6, 17) : 29 + (i * 7 % 23) + randomInt(0, 5))
      : (i === 0 ? 10 : randomInt(3 + i, 9 + i));
    const workflow = workflows[i % workflows.length];
    const prepLot = lots[randomInt(lots.length)];
    for (let n = 0; n < workload; n++) {
      const stage = workflow[n < workflow.length ? n : randomInt(workflow.length)];
      const lot = ['accepted', 'preparing'].includes(stage) && n < workflow.length ? prepLot : lots[randomInt(lots.length)];
      const buyer = buyers[randomInt(buyers.length)];
      const quantity = decimalString(BigInt(randomInt(8, 71)) * (lot.unit === 'ton' ? 1n : 1000n), 3);
      const cost = decimalString((scaledDecimal(quantity, 3) * scaledDecimal(lot.pricePerUnit, 2) + 500n) / 1000n, 2);
      const pending = stage === 'pending';
      const delivered = stage === 'waiting' || stage === 'received';
      const createdAt = new Date(now - randomInt(pending ? 1 : 16 * 60, pending ? 15 * 60 : 96 * 60) * 60000);
      const respondedAt = pending ? null : new Date(+createdAt + hour);
      const deliveryConfirmedAt = delivered ? new Date(+createdAt + 7 * hour) : null;
      const receiptConfirmedAt = stage === 'received' ? new Date(+deliveryConfirmedAt + hour) : null;
      const updatedAt = receiptConfirmedAt ?? deliveryConfirmedAt ?? (pending || stage === 'accepted'
        ? respondedAt ?? createdAt : new Date(+respondedAt + randomInt(1, 6) * hour));
      const orderId = randomUUID(), portionId = randomUUID();
      orders.push({ id: orderId, buyerId: buyer.id, requestId: randomUUID(), requestHash: 'demo-farmer-work',
        mode: 'individual', totalQuantity: quantity, totalCost: cost, createdAt, updatedAt,
        snapshot: { cropId: lot.cropId, varietyId: lot.varietyId, cropName: lot.cropName, unit: lot.unit,
          requestedQuantity: quantity, buyerName: buyer.fullName, businessName: buyer.buyerProfile.businessName,
          buyerPhone: buyer.phone, deliveryAddress: buyer.buyerProfile.address, instructions: '' } });
      portions.push({ id: portionId, orderId, farmerId: farmer.id, quantity, totalCost: cost,
        status: pending ? 'pending' : 'accepted',
        progress: delivered ? 'collected' : pending || stage === 'accepted' ? null : stage,
        createdAt, updatedAt, respondedAt, deliveryConfirmedAt, receiptConfirmedAt,
        snapshot: { fullName: farmer.fullName, phone: farmer.phone, farmName: farm.farmName } });
      items.push({ portionId, listingId: lot.id, quantity, subtotal: cost, snapshot: orderItemSnapshot(lot, farmer),
        createdAt, updatedAt });
      reserved.set(lot, (reserved.get(lot) ?? scaledDecimal(lot.reservedQuantity, 3)) + scaledDecimal(quantity, 3));
    }
  }
  await models.Order.bulkCreate(orders, { transaction });
  await models.OrderPortion.bulkCreate(portions, { transaction });
  await models.OrderItem.bulkCreate(items, { transaction });
  for (const [lot, held] of reserved)
    await lot.update({ reservedQuantity: decimalString(held, 3), version: lot.version + 1 }, { transaction });
  return orders.length;
}
