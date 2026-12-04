// These synthetic accounts and historical sales are independent of the basic
// order walkthrough. Real accounts and the farmer's current stock are never
// used to manufacture past sales.
import { randomInt, randomUUID } from 'node:crypto';
import { Op } from 'sequelize';
import { models } from '../../src/models/index.js';
import { cropSelection } from '../../shared/crop-catalog.js';
import { districts, findPlace } from '../../shared/geography/index.js';

const regions = ['Rangpur', 'Bogura', 'Rajshahi', 'Dinajpur', 'Jashore', 'Cumilla']
  .map(name => findPlace(districts, name));
const products = [
  { crop: 'potato', variety: 'red', price: 28, lotSize: 110 }, { crop: 'tomato', price: 44, lotSize: 65 },
  { crop: 'carrot', price: 52, lotSize: 75 }, { crop: 'cucumber', price: 34, lotSize: 80 },
  { crop: 'radish', price: 23, lotSize: 85 }, { crop: 'pumpkin', price: 85, piece: true, lotSize: 45 },
  { crop: 'corn', price: 12, piece: true, lotSize: 140 },
];
const namesByRegion = [
  ['রুবিনা খাতুন', 'হারুন মিয়া', 'সাবিনা বেগম'],
  ['আবদুল করিম', 'বীণা রায়', 'মনোয়ারা খাতুন'],
  ['সেলিম রেজা', 'পারভীন আক্তার', 'অনিল সরকার'],
  ['প্রতিমা রানী', 'আব্দুল মালেক', 'নাজমা বেগম'],
  ['নিতাই দাস', 'শাহানা পারভীন', 'মিজানুর রহমান'],
  ['আসমা আক্তার', 'মোস্তফা কামাল', 'সুমন চন্দ্র পাল'],
];
const bangla = n => String(n).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]);
const dayMs = 86400000;
// Every district has regular and occasional suppliers; all three appear in a week.
const salesRotation = [0, 1, 0, 2, 0, 1, 0];
const dateInDhaka = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' });
function identity(slot) {
  return {
    id: 'fbde1000-0000-4000-8000-' + String(slot).padStart(12, '0'),
    phone: '0170009' + String(slot).padStart(4, '0'),
    slot,
  };
}

export const marketFarmers = regions.flatMap((region, r) => namesByRegion[r].map((name, f) => {
  const i = r * 3 + f;
  return { ...identity(101 + i), key: 'market-farmer' + (i + 1), name, district: region.bn,
    upazila: region.upazilas[f].bn, farm: region.bn + ' নমুনা খামার ' + bangla(f + 1), village: 'বাজারপাড়া' };
}));
export const marketBuyers = regions.map((region, i) => ({
  ...identity(201 + i), key: 'market-buyer' + (i + 1), name: region.bn + ' বাজার প্রতিনিধি',
  business: region.bn + ' নমুনা আড়ত', type: 'পাইকারি আড়ত', address: 'প্রধান বাজার, ' + region.bn, status: 'approved',
}));

const localBuyerNames = [
  ['নাজিম উদ্দিন', 'লাবনী সাহা', 'ফারুক হোসেন'],
  ['রেহানা আক্তার', 'দীপক রায়', 'আনোয়ার হোসেন'],
  ['শারমিন সুলতানা', 'সৌমেন দাস', 'রফিকুল ইসলাম'],
  ['অপর্ণা রায়', 'কামাল উদ্দিন', 'মাসুদ রানা'],
  ['আরিফুল হক', 'তনুশ্রী পাল', 'ফারজানা ইয়াসমিন'],
  ['সালমা আক্তার', 'রঞ্জন কুমার', 'সাইদুল ইসলাম'],
];
// Rotate the baskets by district so the same crops are not always in high demand.
const buyerBaskets = [
  { type: 'খুচরা বাজার', business: 'সবজি বিপণি', crops: [0, 1, 2, 3] },
  { type: 'রেস্তোরাঁ', business: 'ভাতঘর', crops: [0, 1, 4, 5] },
  { type: 'পাইকারি আড়ত', business: 'ফসল ভাণ্ডার', crops: [1, 2, 3, 4] },
];
export const localBuyers = regions.flatMap((region, r) => buyerBaskets.map((basket, b) => {
  const index = r * buyerBaskets.length + b;
  const town = region.upazilas[b].bn;
  return { ...identity(301 + index), key: 'local-buyer' + (index + 1), name: localBuyerNames[r][b],
    business: town + ' ' + basket.business, type: basket.type, address: town + ' বাজার, ' + region.bn,
    status: 'approved', products: basket.crops.map(offset => products[(r + offset) % products.length]) };
}));

export const marketLots = marketFarmers.flatMap((farmer, i) => products.map((p, j) => {
  const region = Math.floor(i / 3);
  const unit = p.piece ? 'piece' : i % 3 === 2 ? 'ton' : 'kg';
  const scale = unit === 'ton' ? 1000 : 1;
  // Most growers offer a small lot; a few bring a bulk harvest.
  const harvest = randomInt(0, 5) === 0 ? randomInt(130, 301) : randomInt(25, 111);
  return { key: farmer.key + '-' + p.crop, farmer: farmer.key, crop: p.crop, variety: p.variety, unit,
    quantity: Math.round(p.lotSize * harvest / 100) / scale,
    previousQuantity: (120 + region * 24 + (i % 3) * 17 + j * 11) / scale,
    price: (p.price + region + (i % 3) - 1) * scale, status: 'active' };
}));
function marketDemand(buyer, p) {
  return {
    key: buyer.key + '-' + p.crop, buyer: buyer.key, crop: p.crop, variety: p.variety,
    quantity: randomInt(Math.ceil(p.lotSize * 0.7), p.lotSize * 5 + 1),
    unit: p.piece ? 'piece' : 'kg', status: 'active',
    instructions: 'বাছাই করা ফসল বাজারে সরবরাহ করুন।',
  };
}
export const marketDemands = marketBuyers.flatMap((buyer, i) => products.map((p, j) => ({
  ...marketDemand(buyer, p), previousQuantity: 80 + i * 19 + j * 8,
})));
export const localDemands = localBuyers.flatMap(buyer => buyer.products.map(p => marketDemand(buyer, p)));

// Original market rows predate fixture IDs. Match their original values and skip
// ambiguous, edited, or committed stock and requirements.
export async function varyExistingMarketQuantities(transaction) {
  for (const lot of marketLots) {
    const farmer = marketFarmers.find(f => f.key === lot.farmer);
    const crop = cropSelection(lot.crop, lot.variety);
    const descriptionSuffix = ' থেকে বাছাই করা ' + crop.cropName + '। সংগ্রহের আগে সময় জানিয়ে দিন।';
    const description = farmer.farm + descriptionSuffix;
    const rows = await models.CropListing.findAll({ where: {
      farmerId: farmer.id, ...crop, unit: lot.unit, pricePerUnit: lot.price,
      quantity: lot.previousQuantity, version: 1, reservedQuantity: 0, status: 'active', hiddenByAdmin: false,
      description: [description, 'undefined' + descriptionSuffix],
    }, limit: 2, transaction, lock: transaction.LOCK.UPDATE });
    if (rows.length === 1)
      await rows[0].update({ description, quantity: lot.quantity, version: 2 }, { transaction });
  }
  for (const demand of marketDemands) {
    const buyer = marketBuyers.find(b => b.key === demand.buyer);
    const rows = await models.PurchaseRequirement.findAll({ where: {
      buyerId: buyer.id, ...cropSelection(demand.crop, demand.variety), unit: demand.unit,
      quantity: demand.previousQuantity, version: 1, editCount: 0, status: 'active',
      instructions: demand.instructions, deliveryAddress: buyer.address,
    }, limit: 2, transaction, lock: transaction.LOCK.UPDATE });
    if (rows.length !== 1 || Number(rows[0].quantity) === demand.quantity) continue;
    if (!await models.Order.count({ where: { requirementId: rows[0].id }, transaction }))
      await rows[0].update({ quantity: demand.quantity, version: 2 }, { transaction });
  }
}

async function recordSalesDay(transaction, completedAt) {
  const day = Math.floor(completedAt.getTime() / dayMs);
  const orders = [], portions = [], items = [];
  const createdAt = new Date(completedAt.getTime() - dayMs);
  const harvestDate = dateInDhaka.format(createdAt), availableDate = dateInDhaka.format(completedAt);
  for (const [r, region] of regions.entries()) {
    for (const [j, p] of products.entries()) {
      const f = (salesRotation[(day + j) % salesRotation.length] + r) % 3;
      const farmer = marketFarmers[r * 3 + f], buyer = marketBuyers[(day + r + j) % marketBuyers.length];
      const unit = p.piece ? 'piece' : f === 2 ? 'ton' : 'kg';
      const scale = unit === 'ton' ? 1000 : 1;
      const amount = 35 + ((day * (j + 2) + r * 13) % 81);
      const price = p.price + r + ((day + j) % 7) - 3;
      const quantity = (amount / scale).toFixed(3), totalCost = (amount * price).toFixed(2);
      const crop = cropSelection(p.crop, p.variety);
      const orderId = randomUUID(), portionId = randomUUID();
      orders.push({ id: orderId, buyerId: buyer.id, mode: 'individual', requestId: randomUUID(), requestHash: 'demo-completed-sale',
        totalQuantity: quantity, totalCost, createdAt, updatedAt: completedAt, completedAt,
        snapshot: { ...crop, unit, requestedQuantity: quantity, deliveryAddress: buyer.address, instructions: '',
          buyerName: buyer.name, buyerPhone: buyer.phone, businessName: buyer.business } });
      portions.push({ id: portionId, orderId, farmerId: farmer.id, quantity, totalCost,
        status: 'accepted', progress: 'completed', respondedAt: createdAt,
        deliveryConfirmedAt: completedAt, receiptConfirmedAt: completedAt, createdAt, updatedAt: completedAt,
        snapshot: { fullName: farmer.name, phone: farmer.phone, farmName: farmer.farm } });
      items.push({ portionId, quantity, subtotal: totalCost,
        snapshot: { ...crop, unit, pricePerUnit: (price * scale).toFixed(2), harvestDate, availableDate,
          district: region.bn, upazila: farmer.upazila, farmAddress: [farmer.farm, farmer.upazila, region.bn].join(', '),
          farmerName: farmer.name, farmerPhone: farmer.phone, farmName: farmer.farm } });
    }
  }
  await models.Order.bulkCreate(orders, { transaction });
  await models.OrderPortion.bulkCreate(portions, { transaction });
  await models.OrderItem.bulkCreate(items, { transaction });
  return orders.length;
}

// A completed batch and its date marker commit together. Running again next
// week fills only the missing days needed for the current seven-day report.
export async function fillMarketHistory(transaction, SeedVersion, now = new Date()) {
  const today = new Date(dateInDhaka.format(now) + 'T00:00:00+06:00');
  const dates = Array.from({ length: 7 }, (_, i) => new Date(today.getTime() - (6 - i) * dayMs));
  const marker = date => 'market-sales-' + dateInDhaka.format(date);
  const existing = await SeedVersion.findAll({ where: { name: { [Op.in]: dates.map(marker) } }, transaction });
  const recorded = new Set(existing.map(row => row.name));
  let count = 0;
  for (const date of dates) {
    if (recorded.has(marker(date))) continue;
    count += await recordSalesDay(transaction, date);
    await SeedVersion.create({ name: marker(date) }, { transaction });
  }
  return count;
}
