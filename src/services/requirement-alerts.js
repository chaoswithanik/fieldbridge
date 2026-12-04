import { createHash } from 'node:crypto';
import { Op } from 'sequelize';
import { models } from '../models/index.js';
import { sequelize } from '../config/database.js';
import { matchingCropWhere } from '../lib/crop-identity.js';
import { bestCollectiveCombinations, scaledDecimal } from '../lib/collective-matching.js';
import { marketFarmerJoin } from './marketplace.js';

const approvedBuyer = () => ({
  model: models.User, as: 'buyer', attributes: [], required: true,
  where: { role: 'buyer', blocked: false },
  include: [{ model: models.BuyerProfile, as: 'buyerProfile', required: true, attributes: [], where: { status: 'approved' } }],
});

// Record the candidate requirements in the stock transaction. Ranking runs after commit.
export async function queueListingMatches(listing, transaction) {
  if (listing.status !== 'active' || listing.hiddenByAdmin || Number(listing.quantity) <= 0) return;
  const crop = listing.cropId
    ? { cropId: listing.cropId, [Op.or]: [{ varietyId: null }, { varietyId: listing.varietyId ?? null }] }
    : { cropId: null, cropName: listing.cropName };
  const requirements = await models.PurchaseRequirement.findAll({
    where: { ...crop, status: 'active', unit: listing.unit },
    attributes: ['id'], include: [approvedBuyer()], transaction,
  });
  if (requirements.length) {
    const availableAt = new Date();
    await models.RequirementMatchJob.bulkCreate(requirements.map(({ id }) => ({
      requirementId: id, listingId: listing.id, availableAt,
    })), { transaction });
  }
}

async function notifyMatches(job, transaction) {
  const demand = await models.PurchaseRequirement.findOne({
    where: { id: job.requirementId, status: 'active' }, include: [approvedBuyer()], transaction,
  });
  if (!demand) return;
  const stock = await models.CropListing.findAll({
    where: { ...matchingCropWhere(demand), unit: demand.unit, hiddenByAdmin: false, status: 'active', quantity: { [Op.gt]: 0 } },
    attributes: ['id', 'farmerId', 'quantity', 'pricePerUnit', 'availableDate', 'harvestDate', 'district', 'upazila'],
    include: [marketFarmerJoin()], transaction,
  });
  const listing = stock.find(row => row.id === job.listingId);
  if (!listing) return;

  const notice = (key, message) => ({
    recipientId: demand.buyerId,
    requirementId: demand.id,
    matchKey: createHash('sha256').update(demand.id + ':' + key).digest('hex'),
    title: 'ক্রয় চাহিদার সঙ্গে ফসল মিলেছে',
    message: demand.cropName + ' — ' + message,
  });
  // Preserve the original timestamp and read state on repeated stock events.
  const insert = (rows) => models.Notification.bulkCreate(rows, { transaction, updateOnDuplicate: ['matchKey'] });
  const individual = scaledDecimal(listing.quantity, 3) >= scaledDecimal(demand.quantity, 3);
  if (individual) {
    // A collective search can time out even when an individual match is already certain.
    await insert([notice(listing.id + ':0', 'একটি বিজ্ঞাপনেই আপনার চাহিদার পুরো পরিমাণ পাওয়া যাচ্ছে।')]);
  }

  const ranked = await bestCollectiveCombinations(stock, demand.quantity, 'recommended', { prioritizeSingleFarm: true });
  const notices = [];
  for (const match of ranked) {
    if (individual && match.key === listing.id) continue;
    if (!match.members.some(row => row.id === listing.id)) continue;
    const unit = { kg: 'কেজি', ton: 'মেট্রিক টন', piece: 'পিস' }[demand.unit];
    const quantity = new Intl.NumberFormat('bn-BD', { maximumFractionDigits: 3 }).format(Number(match.quantity) / 1000);
    const type = ['পুরো চাহিদা', 'চাহিদার চেয়ে কিছু বেশি', 'আংশিক চাহিদা'][match.category];
    notices.push(notice(match.key + ':' + match.category, `${quantity} ${unit} সরবরাহ পাওয়া যাচ্ছে (${type})।`));
  }
  if (notices.length) await insert(notices);
}

export async function processNextMatchJob() {
  return sequelize.transaction(async transaction => {
    const job = await models.RequirementMatchJob.findOne({
      where: { availableAt: { [Op.lte]: new Date() } }, order: [['availableAt', 'ASC'], ['id', 'ASC']],
      lock: transaction.LOCK.UPDATE, transaction,
    });
    if (!job) return false;
    try {
      await notifyMatches(job, transaction);
    } catch (error) {
      if (error.status !== 503) throw error;
      // The matching engine timed out. Let other requirements proceed before retrying.
      await job.update({ availableAt: new Date(Date.now() + 60000) }, { transaction });
      return true;
    }
    await job.destroy({ transaction });
    return true;
  });
}

export function startMatchWorker() {
  let stopped = false, timer, running;
  async function tick() {
    let delay = 3000;
    try {
      if (await processNextMatchJob()) delay = 0;
    } catch (error) {
      console.error('Requirement match notification processing failed:', error.name);
    }
    if (!stopped) schedule(delay);
  }
  function schedule(delay) {
    timer = setTimeout(() => { running = tick(); }, delay);
    timer.unref();
  }
  schedule(0);
  return async () => {
    stopped = true;
    clearTimeout(timer);
    await running;
  };
}
