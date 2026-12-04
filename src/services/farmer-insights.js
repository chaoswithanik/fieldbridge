import { Op, col, fn, literal, where } from 'sequelize';
import { models } from '../models/index.js';
import { findOwnListing } from './listings.js';
import { marketFarmerJoin } from './marketplace.js';
import { cropSelection, resolveCropName, searchCropCatalog } from '../../shared/crop-catalog.js';
import { districts, findPlace } from '../../shared/geography/index.js';

const week = 7 * 24 * 60 * 60 * 1000;
const minParticipants = 3;

function cropCondition(selection, names, field) {
  const legacy = where(field('cropName'), { [Op.in]: names });
  const id = field('cropId');
  const legacyOnly = { [Op.and]: [{ [Op.or]: [where(id, null), where(id, 'null')] }, legacy] };
  if (!selection) return legacyOnly;
  const known = [where(id, selection.cropId)];
  if (selection.varietyId) known.push(where(field('varietyId'), selection.varietyId));
  return { [Op.or]: [{ [Op.and]: known }, legacyOnly] };
}

const columns = { cropId: 'crop_id', varietyId: 'variety_id', cropName: 'crop_name' };
// Keys are fixed snapshot columns, never request parameters.
const snapshot = key => literal(`JSON_UNQUOTE(JSON_EXTRACT(OrderItem.snapshot, '$.${key}'))`);

function stockTotals(model, scope, unit, include, participantField) {
  const field = key => col(model.name + '.' + key);
  return model.findOne({
    raw: true, where: scope, include,
    attributes: [
      [fn('COUNT', field('id')), 'records'],
      [fn('COUNT', fn('DISTINCT', field(participantField))), 'people'],
      [fn('SUM', unit === 'piece' ? field('quantity') :
        literal(`CASE WHEN ${model.name}.unit = 'ton' THEN ${model.name}.quantity * 1000 ELSE ${model.name}.quantity END`)), 'quantity'],
    ],
  });
}

function publicTotals(row) {
  const records = Number(row.records), people = Number(row.people);
  if (records && people < minParticipants) return null;
  return { quantity: Number(row.quantity || 0), records, people };
}

function completedWeek(items) {
  const orders = new Map(), farmers = new Set(), buyers = new Set();
  let quantity = 0;
  for (const item of items) {
    const amount = Number(item.quantity) * (item.unit === 'ton' ? 1000 : 1);
    const orderId = item['OrderPortion.order.id'];
    const order = orders.get(orderId) ?? { amount: 0, cost: 0 };
    order.amount += amount;
    order.cost += Number(item.subtotal);
    orders.set(orderId, order);
    farmers.add(item['OrderPortion.farmerId']);
    buyers.add(item['OrderPortion.order.buyerId']);
    quantity += amount;
  }
  if (orders.size && Math.min(farmers.size, buyers.size) < minParticipants) return null;
  let priceBand = null;
  if (orders.size >= 5) {
    const prices = [...orders.values()].map(order => order.cost / order.amount).sort((a, b) => a - b);
    const middle = Math.floor(prices.length / 2);
    const median = prices.length % 2 ? prices[middle] : (prices[middle - 1] + prices[middle]) / 2;
    const low = Math.floor(median / 5) * 5;
    priceBand = { low, high: low + 5 };
  }
  return { quantity, orders: orders.size, priceBand };
}

export async function farmerMarketReport(farmerId, listingId, now = new Date()) {
  const listing = await findOwnListing(farmerId, listingId);
  const selection = cropSelection(listing.cropId, listing.varietyId) ?? resolveCropName(listing.cropName);
  const names = selection ? searchCropCatalog('').filter(crop => crop.cropId === selection.cropId &&
    (!selection.varietyId || crop.varietyId === selection.varietyId)).flatMap(crop => crop.terms) : [listing.cropName];
  const district = findPlace(districts, listing.district);
  const places = district?.names ?? [listing.district];
  const unit = listing.unit === 'piece' ? 'piece' : 'kg';
  const units = unit === 'piece' ? ['piece'] : ['kg', 'ton'];
  const scope = model => ({ unit: { [Op.in]: units }, status: 'active',
    [Op.and]: [cropCondition(selection, names, key => col(model + '.' + columns[key]))] });
  const cutoff = new Date(now.getTime() - week);
  const [demand, stock, items] = await Promise.all([
    stockTotals(models.PurchaseRequirement, scope('PurchaseRequirement'), unit, [{
      model: models.User, as: 'buyer', attributes: [], required: true, where: { role: 'buyer', blocked: false },
      include: [{ model: models.BuyerProfile, as: 'buyerProfile', attributes: [], required: true, where: { status: 'approved' } }],
    }], 'buyer_id'),
    stockTotals(models.CropListing, { ...scope('CropListing'), hiddenByAdmin: false,
      quantity: { [Op.gt]: 0 }, district: { [Op.in]: places } }, unit, [marketFarmerJoin()], 'farmer_id'),
    models.OrderItem.findAll({
      raw: true,
      attributes: ['quantity', 'subtotal', [snapshot('unit'), 'unit']],
      where: { [Op.and]: [cropCondition(selection, names, snapshot),
        where(snapshot('district'), { [Op.in]: places }), where(snapshot('unit'), { [Op.in]: units })] },
      include: [{ model: models.OrderPortion, required: true, attributes: ['farmerId'],
        where: { status: 'accepted', progress: 'completed' },
        include: [{ model: models.Order, as: 'order', required: true, attributes: ['id', 'buyerId', 'completedAt'],
          where: { completedAt: { [Op.between]: [new Date(now.getTime() - 2 * week), now] } } }] }],
    }),
  ]);
  const current = [], previous = [];
  for (const item of items) {
    (new Date(item['OrderPortion.order.completedAt']) >= cutoff ? current : previous).push(item);
  }
  const recent = completedWeek(current), prior = completedWeek(previous);
  return {
    crop: selection?.cropName ?? 'এই ফসল', district: district?.bn ?? 'বিজ্ঞাপনের জেলা',
    unit, asOf: now.toISOString(), demand: publicTotals(demand), stock: publicTotals(stock),
    recent: recent && { quantity: recent.quantity, orders: recent.orders },
    prior: prior && { quantity: prior.quantity, orders: prior.orders },
    ownPrice: Number(listing.pricePerUnit) / (listing.unit === 'ton' ? 1000 : 1),
    priceBand: recent?.priceBand ?? null,
  };
}
