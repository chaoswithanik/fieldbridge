import { DataTypes } from 'sequelize';
import { cropSelection } from '../../shared/crop-catalog.js';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { sequelize } from '../../src/config/database.js';
import { env } from '../../src/config/env.js';
import { migrationRunner } from '../../src/config/migrations.js';
import { hashPassword } from '../../src/lib/crypto.js';
import { models } from '../../src/models/index.js';
import { demoAdminId } from '../../src/lib/demo-identities.js';
import { saveListingPhotos, deleteListingPhotos } from '../../src/services/listing-photos.js';
import { saveBuyerDocuments, deleteBuyerDocuments } from '../../src/services/buyer-documents.js';
import { placeOrder, previewOrder, respondToOrder } from '../../src/services/orders.js';
import { confirmReplacement, previewReplacement } from '../../src/services/replacements.js';
import { farmers, buyers, listings, demands, redPotatoLot, redPotatoDemand } from './fixtures.js';

import { seedOrderWork } from './order-work.js';
import { marketFarmers, marketBuyers, marketLots, marketDemands, localBuyers, localDemands,
  fillMarketHistory, varyExistingMarketQuantities } from './market.js';

const adminId = demoAdminId;
const email = (key) => `${key}@fieldbridge.example`;
const phone = (index) => `0170009${String(index).padStart(4, '0')}`;
const uploads = new URL('../../uploads/', import.meta.url);
const passwordFile = new URL('demo-login.txt', uploads);

async function writeDemoDirectory() {
  const examples = [
    ...[...farmers, ...marketFarmers].map((f, i) => ({
      ...f, role: 'farmer', phone: f.phone ?? phone(11 + i), detail: f.district,
    })),
    ...[...buyers, ...marketBuyers, ...localBuyers].map((b, i) => ({
      ...b, role: 'buyer', phone: b.phone ?? phone(21 + i), detail: b.business,
    })),
    { key: 'admin', id: adminId, phone: phone(1), role: 'admin', detail: '' },
  ];
  const rows = await models.User.findAll({
    where: { email: examples.map(account => email(account.key)) },
    attributes: ['id', 'email', 'role', 'phone', 'fullName'], raw: true,
  });
  const accounts = examples.flatMap(({ key, id, role, phone, detail }) => {
    const user = rows.find(row => row.email === email(key) && row.role === role &&
      (id ? row.id === id : row.phone === phone));
    return user ? [{ key, role, name: user.fullName, detail, identifier: user.email }] : [];
  });
  const temp = new URL('demo-accounts-' + randomUUID() + '.tmp', uploads);
  await writeFile(temp, JSON.stringify(accounts), { mode: 0o600 });
  await rename(temp, new URL('demo-accounts.json', uploads));
}

async function demoPassword() {
  const configured = env.demo.password;
  if (configured && (configured.length < 12 || configured.length > 128))
    throw new Error('DEMO_LOGIN_PASSWORD needs 12–128 characters.');
  await mkdir(uploads, { recursive: true });
  try {
    await writeFile(passwordFile, (configured || randomBytes(18).toString('base64url')) + '\n', {
      flag: 'wx', mode: 0o600,
    });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  const password = (await readFile(passwordFile, 'utf8')).trim();
  if (configured && configured !== password)
    throw new Error('DEMO_LOGIN_PASSWORD must match the existing uploads/demo-login.txt password.');
  if (password.length < 12) throw new Error('uploads/demo-login.txt needs a password of at least 12 characters.');
  return password;
}

async function createAccounts(transaction, admin, password, files, farmExamples = farmers, buyerExamples = buyers) {
  const farms = new Map();
  const businesses = new Map();
  const submittedAt = new Date(Date.now() - 2 * 86400000);
  for (const [i, farmer] of farmExamples.entries()) {
    const user = await models.User.create({
      id: farmer.id, role: 'farmer', fullName: farmer.name, email: email(farmer.key), phone: farmer.phone ?? phone(11 + i),
      passwordHash: await hashPassword(password), phoneVerifiedAt: submittedAt,
    }, { transaction });
    const profile = await models.FarmerProfile.create({
      userId: user.id, nid: String(9900000000 + (farmer.slot ?? 11 + i)), farmName: farmer.farm,
      district: farmer.district, upazila: farmer.upazila, village: farmer.village,
      farmAddress: [farmer.farm, farmer.village, farmer.upazila, farmer.district].join(', '),
    }, { transaction });
    farms.set(farmer.key, profile);
  }
  for (const [i, buyer] of buyerExamples.entries()) {
    const user = await models.User.create({
      id: buyer.id, role: 'buyer', fullName: buyer.name, phone: buyer.phone ?? phone(21 + i), email: email(buyer.key),
      passwordHash: await hashPassword(password),
    }, { transaction });
    const reviewed = buyer.status !== 'pending';
    const profile = await models.BuyerProfile.create({
      userId: user.id, businessName: buyer.business, businessType: buyer.type,
      address: buyer.address, status: buyer.status, submittedAt,
      reviewedBy: reviewed ? admin.id : null, reviewedAt: reviewed ? new Date() : null,
      rejectionReason: buyer.status === 'rejected' ? 'ব্যবসার ঠিকানাসহ হালনাগাদ নথি জমা দিন।' : null,
    }, { transaction });
    businesses.set(buyer.key, profile);
    const sample = Buffer.from(`<svg width="780" height="240" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="#f5f4e9"/>
      <g font-family="sans-serif" fill="#193d2d" x="36">
        <text x="36" y="60" font-size="30">FieldBridge demo application</text>
        <text x="36" y="115" font-size="24">Trade license sample for ${email(buyer.key)}</text>
        <text x="36" y="180" font-size="20">Fictional document for application review practice.</text>
      </g></svg>`);
    const [document] = await saveBuyerDocuments([{
      contentType: 'image/webp', documentType: 'trade_license',
      buffer: await sharp(sample).webp().toBuffer(),
    }]);
    files.documents.push(document.filename);
    await models.BuyerDocument.create({
      ...document, buyerId: user.id, applicationVersion: 1,
    }, { transaction });
  }
  return { farms, businesses };
}

async function createInventory(transaction, farms, files, lots = listings) {
  const rows = new Map();
  const today = new Date();
  const dateFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' });
  const day = (offset) => dateFormat.format(new Date(today.getTime() + offset * 86400000));
  for (const [i, lot] of lots.entries()) {
    const farm = farms.get(lot.farmer);
    const crop = cropSelection(lot.crop, lot.variety);
    const buffer = await readFile(new URL(`crops/${lot.crop}.webp`, import.meta.url));
    // Each listing owns its upload so a farmer can safely edit or delete the photos.
    const photoFilenames = await saveListingPhotos([{ buffer }]);
    files.photos.push(...photoFilenames);
    const row = await models.CropListing.create({
      farmerId: farm.userId, ...crop, quantity: lot.quantity, unit: lot.unit,
      pricePerUnit: lot.price, status: lot.status, photoFilenames,
      harvestDate: day(-(i % 4)), availableDate: day(i % 3),
      district: farm.district, upazila: farm.upazila, farmAddress: farm.farmAddress,
      description: `${farm.farmName} থেকে বাছাই করা ${crop.cropName}। সংগ্রহের আগে সময় জানিয়ে দিন।`,
    }, { transaction });
    rows.set(lot.key, row);
  }
  return rows;
}

async function createDemands(transaction, businesses, examples = demands) {
  const rows = new Map();
  for (const demand of examples) {
    const business = businesses.get(demand.buyer);
    const row = await models.PurchaseRequirement.create({
      buyerId: business.userId, ...cropSelection(demand.crop, demand.variety), quantity: demand.quantity,
      unit: demand.unit, deliveryAddress: business.address, instructions: demand.instructions,
      status: demand.status,
    }, { transaction });
    rows.set(demand.key, row);
  }
  return rows;
}

async function createOrders(transaction, inventory, requirements) {
  async function order(key, lots) {
    const { id, buyerId } = requirements.get(key);
    const listingIds = lots.map((lot) => inventory.get(lot).id);
    const { quoteToken } = await previewOrder(buyerId, { requirementId: id, listingIds }, transaction);
    return (await placeOrder(buyerId, { quoteToken, requestId: randomUUID() }, transaction)).order;
  }
  async function respond(order, lot, decision) {
    const listing = inventory.get(lot);
    const portion = order.portions.find((p) => p.items.some((item) => item.listingId === listing.id));
    await respondToOrder(listing.farmerId, portion.id, { decision, version: portion.version }, transaction);
  }

  await order('awaiting', ['corn-main']);
  const finished = await order('finished', ['corn-main']);
  await respond(finished, 'corn-main', 'accepted');
  await requirements.get('finished').update({ status: 'fulfilled', version: 2 }, { transaction });
  await models.Notification.update({ readAt: new Date() }, { where: { orderId: finished.id }, transaction });

  const split = await order('split', ['corn-35', 'corn-25']);
  await respond(split, 'corn-35', 'accepted');
  await respond(split, 'corn-25', 'rejected');
  const declined = await order('declined', ['corn-25']);
  await respond(declined, 'corn-25', 'rejected');

  const replaced = await order('replacement', ['corn-25']);
  await respond(replaced, 'corn-25', 'rejected');
  const { buyerId } = requirements.get('replacement');
  const { quoteToken } = await previewReplacement(buyerId, replaced.id, {
    listingIds: [inventory.get('corn-backup').id],
  }, transaction);
  await confirmReplacement(buyerId, replaced.id, { quoteToken, requestId: randomUUID() }, transaction);
}

async function seed() {
  if (env.nodeEnv === 'production') throw new Error('Run the demo against a development database.');
  if (!sequelize) throw new Error('Configure MySQL in .env before running the demo.');
  await migrationRunner(sequelize).up();
  const SeedVersion = sequelize.define('DemoSeedVersion', {
    name: { type: DataTypes.STRING(80), primaryKey: true },
  }, { tableName: env.database.tablePrefix + 'demo_seed_versions', timestamps: false });
  await SeedVersion.sync();
  const files = { photos: [], documents: [] };
  try {
    return await sequelize.transaction(async (transaction) => {
      let base = 'installed';
      let admin = await models.User.findByPk(adminId, { transaction, lock: transaction.LOCK.UPDATE });
      const version = 'potato-variety';
      if (!admin) {
        const password = await demoPassword();
        admin = await models.User.create({
          id: adminId, role: 'admin', fullName: 'ডেমো প্রশাসক', email: email('admin'),
          phone: phone(1), passwordHash: await hashPassword(password),
        }, { transaction });
        const { farms, businesses } = await createAccounts(transaction, admin, password, files);
        const inventory = await createInventory(transaction, farms, files, [...listings, redPotatoLot]);
        const requirements = await createDemands(transaction, businesses, [...demands, redPotatoDemand]);
        await createOrders(transaction, inventory, requirements);
        await SeedVersion.create({ name: version }, { transaction });
        base = 'created';
      } else if (!await SeedVersion.findByPk(version, { transaction })) {
        const farmer = await models.User.findOne({ where: { email: email(redPotatoLot.farmer) }, transaction });
        const buyer = await models.User.findOne({ where: { email: email(redPotatoDemand.buyer) }, transaction });
        const farm = farmer && await models.FarmerProfile.findByPk(farmer.id, { transaction });
        const business = buyer && await models.BuyerProfile.findByPk(buyer.id, { transaction });
        if (farm && business) {
          await createInventory(transaction, new Map([[redPotatoLot.farmer, farm]]), files, [redPotatoLot]);
          await createDemands(transaction, new Map([[redPotatoDemand.buyer, business]]), [redPotatoDemand]);
          await SeedVersion.create({ name: version }, { transaction });
          base = 'upgraded';
        } else base = 'missing-actors';
      }
      const marketVersion = 'six-district-market';
      const installed = await SeedVersion.findByPk(marketVersion, { transaction });
      const quantitiesVersion = 'varied-market-quantities-v2';
      if (installed && !await SeedVersion.findByPk(quantitiesVersion, { transaction })) {
        await varyExistingMarketQuantities(transaction);
        await SeedVersion.create({ name: quantitiesVersion }, { transaction });
      }
      const namesVersion = 'distinct-market-farmer-names';
      if (installed && !await SeedVersion.findByPk(namesVersion, { transaction })) {
        const oldNames = ['রুবিনা খাতুন', 'হারুন মিয়া', 'সাবিনা বেগম'];
        for (const [i, farmer] of marketFarmers.entries()) {
          const fullName = oldNames[i % oldNames.length];
          if (farmer.name !== fullName) {
            await models.User.update({ fullName: farmer.name }, {
              where: { id: farmer.id, role: 'farmer', fullName }, transaction,
            });
          }
        }
        await SeedVersion.create({ name: namesVersion }, { transaction });
      }
      let work = 0;
      const seedWorkOnce = async (name, growers, customers, expanded) => {
        if (await SeedVersion.findByPk(name, { transaction })) return;
        work += await seedOrderWork(transaction, growers, customers, expanded);
        await SeedVersion.create({ name }, { transaction });
      };
      await seedWorkOnce('basic-farmer-order-work', farmers, buyers, false);
      if (!installed && !process.argv.includes('--market')) return { base, work };
      if (!installed) {
        const { farms, businesses } = await createAccounts(transaction, admin, await demoPassword(), files, marketFarmers, marketBuyers);
        await createInventory(transaction, farms, files, marketLots);
        await createDemands(transaction, businesses, marketDemands);
        await SeedVersion.create({ name: marketVersion }, { transaction });
        await SeedVersion.create({ name: quantitiesVersion }, { transaction });
        await SeedVersion.create({ name: namesVersion }, { transaction });
      }
      const localVersion = 'district-buyer-baskets';
      const addedLocalBuyers = process.argv.includes('--market') && !await SeedVersion.findByPk(localVersion, { transaction });
      if (addedLocalBuyers) {
        const { businesses } = await createAccounts(transaction, admin, await demoPassword(), files, [], localBuyers);
        await createDemands(transaction, businesses, localDemands);
        await SeedVersion.create({ name: localVersion }, { transaction });
      }
      await seedWorkOnce('market-farmer-order-work', marketFarmers, [...marketBuyers, ...localBuyers], true);
      if (!process.argv.includes('--market')) return { base, work };
      const sales = await fillMarketHistory(transaction, SeedVersion);
      return { base, work, addedMarket: !installed, addedLocalBuyers, sales };
    });
  } catch (error) {
    await Promise.all([deleteListingPhotos(files.photos), deleteBuyerDocuments(files.documents)]);
    throw error;
  }
}

try {
  const result = await seed();
  await writeDemoDirectory();
  console.log({
    created: `Created 1 admin, ${farmers.length} farmers, ${buyers.length} buyers, ${listings.length + 1} listings, ${demands.length + 1} demands and 5 orders.`,
    upgraded: 'Added the red potato listing and demand to your existing demo.',
    installed: 'Demo already installed. Your demo activity has been preserved.',
    'missing-actors': 'Existing demo preserved. The red potato example needs the original farmer3 and buyer accounts.',
  }[result.base]);
  console.log('New in-progress demo orders:', result.work);
  if (result.sales !== undefined) {
    if (result.addedMarket) console.log('Added six districts of market data: 18 farmers, 6 buyers, 126 listings and 42 active demands.');
    if (result.addedLocalBuyers) console.log(`Added ${localBuyers.length} local buyers and ${localDemands.length} district crop demands.`);
    console.log('New completed demo orders:', result.sales);
    console.log('Market analysis: market-farmer1@fieldbridge.example → /account/listings');
  }
  console.log('Login emails (@fieldbridge.example): admin, farmer1–farmer5, buyer, wholesale, pending, rejected.');
  console.log('Shared local password: uploads/demo-login.txt');
  console.log('Start with buyer@fieldbridge.example at /requirements to explore crop matches.');
} catch (error) {
  console.error('Demo setup failed.', error.name === 'SequelizeUniqueConstraintError'
    ? 'A demo identity is already in use. Existing accounts were preserved.'
    : error.message);
  process.exitCode = 1;
} finally {
  await sequelize?.close();
}
