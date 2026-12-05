import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

if (process.env.AUTH_INTEGRATION !== '1') {
  test('hosted demo integration tests (npm run test:integration)', { skip: true }, () => {});
} else {
  if (!/^fb_test_[a-f0-9]{12}_$/.test(process.env.AUTH_TEST_TABLE_PREFIX || ''))
    throw new Error('Isolated test tables required.');
  const { env } = await import('../src/config/env.js');
  const originalDemo = env.demo, originalNodeEnv = env.nodeEnv;
  env.nodeEnv = 'production';
  const password = randomBytes(18).toString('base64url');
  env.demo = { enabled: true, password };
  const { app } = await import('../src/app.js');
  const { sequelize } = await import('../src/config/database.js');
  const { models } = await import('../src/models/index.js');
  const { migrationRunner } = await import('../src/config/migrations.js');
  const { hashPassword } = await import('../src/lib/crypto.js');
  const { demoIdentities } = await import('../src/lib/demo-identities.js');
  const { restoreDemoPhotos } = await import('../src/services/demo-photos.js');
  const { listingPhotoDirectory, deleteListingPhotos } = await import('../src/services/listing-photos.js');
  const { newSession } = await import('../src/services/auth.js');
  const users = {};
  const photoFiles = [];
  let photoListing;
  let server, base;

  before(async () => {
    await migrationRunner(sequelize).up();
    const passwordHash = await hashPassword(password);
    for (const key of ['farmer1', 'buyer', 'admin', 'market-farmer1']) {
      const identity = demoIdentities.find(account => account.key === key);
      const user = await models.User.create({
        id: key === 'market-farmer1' ? randomUUID() : identity.id,
        email: identity.identifier, phone: identity.phone, role: identity.role,
        fullName: `Demo ${key}`, passwordHash, phoneVerifiedAt: new Date(),
      });
      users[key] = user;
      if (identity.role === 'farmer') await models.FarmerProfile.create({
        userId: user.id, nid: key === 'farmer1' ? '9900000011' : '9900000101',
        district: 'রংপুর', upazila: 'গঙ্গাচড়া', village: 'পরীক্ষা', farmAddress: 'পরীক্ষার খামার',
      });
      if (identity.role === 'buyer') await models.BuyerProfile.create({
        userId: user.id, businessName: 'পরীক্ষার বাজার', businessType: 'পাইকারি',
        address: 'ঢাকা', status: 'approved', submittedAt: new Date(),
      });
    }
    await models.User.create({
      role: 'admin', fullName: 'Private administrator', email: 'private-admin@example.test',
      phone: '01800000401', passwordHash,
    });
    server = await new Promise((resolve, reject) => {
      const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
      instance.once('error', reject);
    });
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(async () => {
    env.demo = originalDemo;
    env.nodeEnv = originalNodeEnv;
    if (server) await new Promise(resolve => server.close(resolve));
    await deleteListingPhotos(photoFiles);
    await sequelize.close();
  });

  async function request(path = '', { origin = env.clientOrigin, body } = {}) {
    const response = await fetch(base + (path.startsWith('/api/') ? path : '/api/demo/accounts' + path), {
      method: 'POST', headers: {
        ...(origin ? { Origin: origin } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      }, ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, headers: response.headers, data: await response.json() };
  }

  test('the hosted menu works in production and lists only seeded identities without credentials', async () => {
    const result = await request();
    assert.equal(result.status, 200);
    assert.equal(result.headers.get('cache-control'), 'no-store');
    assert.deepEqual(result.data.accounts.map(account => account.key), ['farmer1', 'buyer', 'admin']);
    for (const account of result.data.accounts)
      assert.deepEqual(Object.keys(account).sort(), ['detail', 'key', 'name', 'role']);
    assert(!JSON.stringify(result.data).includes(password));
  });

  test('the selected demo credentials can log in through the normal authentication route', async () => {
    for (const key of ['farmer1', 'buyer', 'admin']) {
      const selected = await request('/' + key);
      assert.equal(selected.status, 200);
      assert.equal(selected.headers.get('cache-control'), 'no-store');
      assert.equal(selected.data.identifier, `${key}@fieldbridge.example`);
      assert.equal(selected.data.password, password);
      const login = await request('/api/auth/login', { body: {
        identifier: selected.data.identifier, password: selected.data.password,
      } });
      assert.equal(login.status, 200, JSON.stringify(login.data));
      assert.equal(login.data.user.id, users[key].id);
    }
  });

  test('ordinary administrators, unknown keys and accounts with a different seed ID are never exposed', async () => {
    for (const key of ['private-admin', 'unknown', 'market-farmer1']) {
      const result = await request('/' + key);
      assert.equal(result.status, 404);
      assert.equal(result.data.password, undefined);
    }
  });

  test('disabled hosted demo mode refuses both the directory and credentials', async t => {
    env.demo.enabled = false;
    t.after(() => { env.demo.enabled = true; });
    for (const path of ['', '/admin']) {
      const result = await request(path);
      assert.equal(result.status, 404);
      assert.equal(result.data.password, undefined);
    }
  });

  test('missing and unrelated origins cannot retrieve demo credentials', async () => {
    for (const origin of ['', 'https://untrusted.example']) {
      const result = await request('/admin', { origin });
      assert.equal(result.status, 403);
      assert.equal(result.data.password, undefined);
    }
  });

  test('a stale configured password is not returned as usable demo credentials', async t => {
    env.demo.password = 'A-different-demo-password';
    t.after(() => { env.demo.password = password; });
    const result = await request('/farmer1');
    assert.equal(result.status, 503);
    assert.equal(result.data.password, undefined);
    assert(!JSON.stringify(result.data).includes(env.demo.password));
  });

  test('blocked demo users disappear from the menu and cannot disclose credentials', async t => {
    await users.farmer1.update({ blocked: true });
    t.after(() => users.farmer1.update({ blocked: false }));
    assert.equal((await request()).data.accounts.some(account => account.key === 'farmer1'), false);
    assert.equal((await request('/farmer1')).status, 404);
  });

  async function createPhotoListing(farmer, overrides = {}) {
    const values = {
      farmerId: farmer.id, cropId: 'pumpkin', cropName: 'মিষ্টিকুমড়া', quantity: '37.000',
      reservedQuantity: '2.000', unit: 'piece', pricePerUnit: '90.00',
      harvestDate: '2026-12-01', availableDate: '2026-12-05', district: 'রংপুর',
      upazila: 'গঙ্গাচড়া', farmAddress: 'নমুনা খামার',
      description: 'নমুনা খামার থেকে বাছাই করা মিষ্টিকুমড়া। সংগ্রহের আগে সময় জানিয়ে দিন।',
      photoFilenames: [randomUUID() + '.webp'], ...overrides,
    };
    photoFiles.push(...values.photoFilenames);
    return models.CropListing.create(values);
  }

  test('missing demo crop photos are restored and served through the marketplace and owner routes', async () => {
    photoListing = await createPhotoListing(users.farmer1);
    const filename = photoListing.photoFilenames[0];
    const publicUrl = `${base}/api/marketplace/listings/${photoListing.id}/photos/${filename}`;
    assert.equal((await fetch(publicUrl)).status, 404);
    assert.equal((await restoreDemoPhotos()).restored, 1);
    const expected = await readFile(new URL('../scripts/demo/crops/pumpkin.webp', import.meta.url));
    assert.deepEqual(await readFile(join(listingPhotoDirectory, filename)), expected);
    const publicPhoto = await fetch(publicUrl);
    assert.equal(publicPhoto.status, 200);
    assert.match(publicPhoto.headers.get('content-type'), /image\/webp/);
    assert.deepEqual(Buffer.from(await publicPhoto.arrayBuffer()), expected);
    const session = await newSession(users.farmer1.id);
    const ownPhoto = await fetch(`${base}/api/farmer/listings/${photoListing.id}/photos/${filename}`, {
      headers: { Cookie: `fieldbridge_session=${session.token}` },
    });
    assert.equal(ownPhoto.status, 200);
    assert.deepEqual(Buffer.from(await ownPhoto.arrayBuffer()), expected);
  });

  test('repeating demo photo repair preserves existing image bytes and all database listing fields', async () => {
    const original = (await models.CropListing.findByPk(photoListing.id)).toJSON();
    const filename = photoListing.photoFilenames[0];
    const custom = await readFile(new URL('../scripts/demo/crops/carrot.webp', import.meta.url));
    await writeFile(join(listingPhotoDirectory, filename), custom);
    const result = await restoreDemoPhotos();
    assert.equal(result.restored, 0);
    assert.equal(result.existing, 1);
    assert.deepEqual(await readFile(join(listingPhotoDirectory, filename)), custom);
    assert.deepEqual((await models.CropListing.findByPk(photoListing.id)).toJSON(), original);
  });

  test('photo repair skips other growers, mismatched seed IDs, edited samples and unsafe filenames', async () => {
    const realFarmer = await models.User.create({
      role: 'farmer', fullName: 'Private grower', email: 'private-grower@example.test',
      phone: '01800000402', passwordHash: 'unused', phoneVerifiedAt: new Date(),
    });
    const skipped = [
      await createPhotoListing(realFarmer),
      await createPhotoListing(users['market-farmer1']),
      await createPhotoListing(users.farmer1, { description: 'কৃষকের নিজের বদলে দেওয়া বিজ্ঞাপন।' }),
      await createPhotoListing(users.farmer1, { photoFilenames: [randomUUID() + '.webp', randomUUID() + '.webp'] }),
      await createPhotoListing(users.farmer1, { photoFilenames: ['../not-a-demo-photo.webp'] }),
    ];
    const result = await restoreDemoPhotos();
    assert.equal(result.restored, 0);
    assert.equal(result.skipped, skipped.length - 2); // Non-seed growers are excluded by the query.
    for (const listing of skipped.slice(0, -1)) for (const filename of listing.photoFilenames)
      await assert.rejects(readFile(join(listingPhotoDirectory, filename)), { code: 'ENOENT' });
  });
}
