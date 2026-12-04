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

// Requirements store a delivery address as free text. Use the district at the
// end of that address; a district mentioned in a road or business name is not enough.
function deliveryDistrictCondition(district) {
  if (!district) return literal('1 = 0');
  const names = district.names.map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const pattern = '(^|[[:space:],;ঃ:])(' + names.join('|') +
    ')([[:space:]]+(জেলা|district))?([[:space:],-]+[0-9০-৯]{4})?[[:space:].।]*$';
  return where(col('PurchaseRequirement.delivery_address'), { [Op.regexp]: pattern });
}

function balance(demand, stock) {
  if (!demand || !stock) return 'insufficient';
  if (!demand.records && !stock.records) return 'none';
  if (!demand.records) return 'stockOnly';
  if (!stock.records) return 'demandOnly';
  if (demand.quantity > stock.quantity) return 'moreDemand';
  if (demand.quantity < stock.quantity) return 'moreStock';
  return 'equal';
}

function completedWeek(items) {
  const orders = new Map(), farmers = new Set(), buyers = new Set();
  let quantity = 0;
  for (const item of items) {
    const amount = Number(item.quantity) * (item.unit === 'ton' ? 1000 : 1);
    quantity += amount;
    const orderId = item['OrderPortion.order.id'];
    const order = orders.get(orderId) ?? { amount: 0, cost: 0 };
    order.amount += amount;
    order.cost += Number(item.subtotal);
    orders.set(orderId, order);
    farmers.add(item['OrderPortion.farmerId']);
    buyers.add(item['OrderPortion.order.buyerId']);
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
  return { orders: orders.size, quantity, priceBand };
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
  const scope = (model, ...conditions) => ({ unit: { [Op.in]: units }, status: 'active',
    [Op.and]: [cropCondition(selection, names, key => col(model + '.' + columns[key])), ...conditions] });
  const cutoff = new Date(now.getTime() - week);
  const [demand, stock, items] = await Promise.all([
    stockTotals(models.PurchaseRequirement, scope('PurchaseRequirement', deliveryDistrictCondition(district)), unit, [{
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
        include: [{ model: models.Order, as: 'order', required: true, attributes: ['id', 'buyerId'],
          where: { completedAt: { [Op.between]: [cutoff, now] } } }] }],
    }),
  ]);
  const recent = completedWeek(items);
  const band = recent?.priceBand;
  const ownPrice = Number(listing.pricePerUnit) / (listing.unit === 'ton' ? 1000 : 1);
  const localDemand = district ? publicTotals(demand) : null;
  const localStock = publicTotals(stock);
  return {
    crop: selection?.cropName ?? 'এই ফসল', district: district?.bn ?? 'বিজ্ঞাপনের জেলা',
    asOf: now.toISOString(), balance: balance(localDemand, localStock),
    demand: !localDemand ? 'insufficient' : localDemand.records ? 'active' : 'none',
    stock: !localStock ? 'insufficient' : localStock.records ? 'available' : 'none',
    sales: !recent ? 'insufficient' : recent.orders ? 'active' : 'none',
    price: !band ? 'insufficient' : ownPrice < band.low ? 'below' : ownPrice >= band.high ? 'above' : 'within',
    figures: {
      unit, demand: localDemand, stock: localStock,
      completed: recent && { quantity: recent.quantity, orders: recent.orders },
      ownPrice, priceBand: band ?? null,
    },
  };
}
