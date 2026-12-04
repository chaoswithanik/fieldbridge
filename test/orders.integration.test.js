import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
if (process.env.AUTH_INTEGRATION !== '1') {
  test(
    'MySQL order and notification integration tests (npm run test:integration)',
    { skip: true },
    () => {},
  );
} else {
  if (!/^fb_test_[a-f0-9]{12}_$/.test(process.env.AUTH_TEST_TABLE_PREFIX || ''))
    throw new Error('Isolated tables required');
  const { app } = await import('../src/app.js'),
    { sequelize } = await import('../src/config/database.js'),
    { models } = await import('../src/models/index.js');
  const { migrationRunner } = await import('../src/config/migrations.js'),
    { env } = await import('../src/config/env.js');
  const { hashPassword } = await import('../src/lib/crypto.js'),
    { newSession } = await import('../src/services/auth.js');
  const { editListing } = await import('../src/services/listings.js');
  const { readOrder, listOrders } = await import('../src/services/orders.js');
  const actors = {},
    cookies = {};
  let server,
    base,
    index = 0;
  const fixture = {
    cropName: 'পরীক্ষার ধান',
    quantity: '1000.000',
    unit: 'kg',
    pricePerUnit: '20.00',
    harvestDate: '2026-11-23',
    availableDate: '2026-11-25',
    district: 'বগুড়া',
    upazila: 'শিবগঞ্জ',
    farmAddress: 'পরীক্ষার খামারের ঠিকানা',
    description: 'পরীক্ষার ফসলের বিবরণ',
    photoFilenames: ['c382327b-5682-4ab4-baf6-2d70ec977eb5.webp'],
  };
  before(async () => {
    await migrationRunner(sequelize).up();
    const passwordHash = await hashPassword('OrderTest123');
    for (const [i, name] of [
      'buyer',
      'other',
      'pending',
      'admin',
      'farmer1',
      'farmer2',
      'farmer3',
    ].entries()) {
      const role = name.startsWith('farmer') ? 'farmer' : name === 'admin' ? 'admin' : 'buyer';
      actors[name] = await models.User.create({
        role,
        fullName: `পরীক্ষার ${name}`,
        phone: `0190000006${i}`,
        passwordHash,
        phoneVerifiedAt: role === 'farmer' ? new Date() : null,
      });
      if (role === 'buyer')
        await models.BuyerProfile.create({
          userId: actors[name].id,
          businessName: 'পরীক্ষার ব্যবসা',
          businessType: 'পাইকারি',
          address: 'পরীক্ষার গুদাম, ঢাকা',
          status: name === 'pending' ? 'pending' : 'approved',
          submittedAt: new Date(),
        });
      if (role === 'farmer')
        await models.FarmerProfile.create({
          userId: actors[name].id,
          nid: `123456780${i}`,
          district: 'বগুড়া',
          upazila: 'শিবগঞ্জ',
          village: 'মহাস্থান',
          farmAddress: 'কৃষকের প্রোফাইলের ঠিকানা',
          farmName: 'সবুজ কৃষি খামার',
        });
      cookies[name] = `fieldbridge_session=${(await newSession(actors[name].id)).token}`;
    }
    server = await new Promise((resolve, reject) => {
      const instance = app.listen(0, '127.0.0.1', (error) =>
        error ? reject(error) : resolve(instance),
      );
    });
    base = `http://127.0.0.1:${server.address().port}/api`;
  });
  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await sequelize.close();
  });
  async function request(
    path,
    { method = 'GET', body, actor = 'buyer', origin = env.clientOrigin } = {},
  ) {
    const response = await fetch(`${base}/${path}`, {
      method,
      headers: {
        Origin: origin,
        ...(actor ? { Cookie: cookies[actor] } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, data: await response.json(), headers: response.headers };
  }
  async function setup(
    quantities = ['1000.000'],
    requested = '600.000',
    buyer = 'buyer',
    farmers = ['farmer1', 'farmer2', 'farmer3'],
  ) {
    const cropName = `অর্ডারের ধান ${++index}`;
    const requirement = await models.PurchaseRequirement.create({
      buyerId: actors[buyer].id,
      cropName,
      quantity: requested,
      unit: 'kg',
      deliveryAddress: 'পরীক্ষার ডেলিভারি গুদাম, ঢাকা',
      instructions: 'শুকনো বস্তায় প্যাকেট করুন।',
    });
    const listings = await models.CropListing.bulkCreate(
      quantities.map((quantity, i) => ({
        ...fixture,
        cropName,
        quantity,
        farmerId: actors[farmers[i % farmers.length]].id,
      })),
    );
    return { requirement, listings };
  }
  async function quote(set, actor = 'buyer') {
    const result = await request('orders/quote', {
      method: 'POST',
      body: { requirementId: set.requirement.id, listingIds: set.listings.map((row) => row.id) },
      actor,
    });
    assert.equal(result.status, 200, JSON.stringify(result.data));
    return result.data;
  }
  async function place(set, actor = 'buyer') {
    const preview = await quote(set, actor);
    const result = await request('orders', {
      method: 'POST',
      body: { quoteToken: preview.quoteToken, requestId: randomUUID() },
      actor,
    });
    assert.equal(result.status, 201, JSON.stringify(result.data));
    return result.data.order;
  }
  async function respond(order, farmer, decision = 'accepted') {
    const portion = order.portions.find((p) => p.farmer.phone === actors[farmer].phone);
    return request(`orders/portions/${portion.id}/respond`, {
      method: 'POST',
      body: { decision, version: portion.version },
      actor: farmer,
    });
  }

  test('farmer work list and brief are scoped to the farmer and distinguish both sides of delivery', async () => {
    const order = await place(await setup(['300.000', '300.000']));
    const list = (filter = 'all', actor = 'farmer1') => request('farmer/orders?filter=' + filter, { actor });
    const brief = actor => request('farmer/orders/brief', { actor, method: 'POST' });
    assert.equal((await list('all', 'buyer')).status, 403);
    assert.equal((await brief('buyer')).status, 403);
    assert.equal((await list('invalid')).status, 422);
    assert.equal((await list('action', 'farmer3')).data.orders.length, 0);
    const empty = (await brief('farmer3')).data;
    assert.equal(empty.first, null);
    assert.deepEqual(empty.preparation, []);
    const pending = (await list('action')).data;
    assert.deepEqual(pending.counts, { all: 1, action: 1, waiting: 0, closed: 0 });
    assert.equal(pending.orders[0].stage, 'pending');
    assert.equal(pending.orders[0].portion.quantity, '300.000');
    assert.doesNotMatch(JSON.stringify(pending), /phone|address|snapshot|buyerId/i);
    const summary = (await brief('farmer1')).data;
    assert.equal(summary.first.orderId, order.id);
    assert.equal(summary.first.stage, 'pending');
    let part = (await respond(order, 'farmer1')).data.order.portions[0];
    const prep = (await brief('farmer1')).data.preparation;
    assert.equal(prep.length, 1);
    assert.deepEqual(prep[0].orders, [{ orderId: order.id, quantity: '300.000' }]);
    for (const stage of ['preparing', 'ready_for_collection', 'collected', 'delivered']) {
      const result = await request('orders/portions/' + part.id + '/progress', {
        actor: 'farmer1', method: 'POST', body: { version: part.version, progress: stage },
      });
      part = result.data.order.portions[0];
    }
    assert.equal((await list('waiting')).data.orders[0].stage, 'waiting');
    const delivered = (await brief('farmer1')).data;
    assert.equal(delivered.first, null);
    assert.deepEqual(delivered.preparation, []);
    assert.equal(delivered.waiting.count, 1);
    assert.equal(delivered.waiting.orderId, order.id);
    assert.equal((await list('action', 'farmer2')).data.orders[0].stage, 'pending');
    const received = await request('orders/' + order.id + '/portions/' + part.id + '/receipt', {
      method: 'POST', body: { version: part.version },
    });
    assert.equal(received.status, 200);
    const ready = (await list('action')).data.orders[0];
    assert.equal(ready.stage, 'received');
    assert.equal((await request('orders/portions/' + part.id + '/progress', {
      actor: 'farmer1', method: 'POST', body: { version: ready.portion.version, progress: 'completed' },
    })).status, 200);
    assert.equal((await list('closed')).data.orders[0].stage, 'completed');
  });

  test('only the assigned farmer advances an accepted portion, one stage at a time', async () => {
    const set = await setup(['300.000', '300.000']);
    const order = await place(set);
    const first = order.portions.find((p) => p.farmer.phone === actors.farmer1.phone);
    const advance = (progress, version, actor = 'farmer1') =>
      request(`orders/portions/${first.id}/progress`, { method: 'POST', body: { progress, version }, actor });
    assert.equal((await advance('preparing', first.version)).status, 409);
    const accepted = await respond(order, 'farmer1');
    const initial = accepted.data.order.portions[0];
    assert.equal(initial.progress, 'accepted');
    let version = initial.version;
    assert.equal((await advance('preparing', version, 'farmer2')).status, 404);
    assert.equal((await advance('preparing', version, 'buyer')).status, 403);
    assert.equal((await advance('completed', version)).status, 409);
    assert.equal((await advance('preparing', version - 1)).status, 409);
    const notices = () => models.Notification.count({ where: { orderId: order.id, recipientId: actors.buyer.id } });
    const before = await notices();
    for (const stage of ['preparing', 'ready_for_collection', 'collected', 'delivered', 'completed']) {
      if (stage === 'delivered') assert.equal((await advance('completed', version)).status, 409);
      const results = await Promise.all([advance(stage, version), advance(stage, version)]);
      for (const result of results) {
        assert.equal(result.status, 200);
        assert.equal(result.data.order.portions.length, 1);
        assert.equal(result.data.order.portions[0].progress, stage);
        assert.equal(result.data.order.portions[0].version, version + 1);
      }
      version += 1;
    }
    assert.equal(await notices(), before + 5);
    assert.equal((await advance('collected', version)).status, 409);
    const latest = (await request(`orders/${order.id}`)).data.order;
    assert.equal(latest.portions.find((p) => p.id === first.id).progress, 'completed');
    assert.equal(latest.portions.find((p) => p.id !== first.id).progress, null);
    assert.equal(latest.acceptedQuantity, '300.000');
    await set.listings[0].reload();
    assert.equal(set.listings[0].quantity, '0.000');
    assert.equal(set.listings[0].reservedQuantity, '0.000');
  });

  test('COD delivery and buyer receipt are independent per portion, including after completion', async () => {
    const set = await setup(['300.000', '300.000']);
    const order = await place(set);
    for (const farmer of ['farmer1', 'farmer2']) {
      const { data } = await respond(order, farmer);
      let portion = data.order.portions[0];
      const advance = (progress) => request(`orders/portions/${portion.id}/progress`, {
        method: 'POST', actor: farmer, body: { progress, version: portion.version },
      });
      const receipt = (actor = 'buyer', version = portion.version) => request(
        `orders/${order.id}/portions/${portion.id}/receipt`, { method: 'POST', actor, body: { version } },
      );
      assert.equal((await receipt()).status, 409);
      for (const stage of ['preparing', 'ready_for_collection', 'collected', 'delivered']) {
        const result = await advance(stage);
        assert.equal(result.status, 200);
        portion = result.data.order.portions[0];
      }
      assert.ok(portion.deliveryConfirmedAt);
      assert.equal(portion.receiptConfirmedAt, null);
      assert.equal((await receipt('other')).status, 404);
      assert.equal((await receipt(farmer)).status, 403);
      assert.equal((await receipt('pending')).status, 403);
      assert.equal((await receipt('buyer', portion.version - 1)).status, 409);
      if (farmer === 'farmer2') {
        const result = await advance('completed');
        assert.equal(result.status, 200);
        portion = result.data.order.portions[0];
      }
      const notices = () => models.Notification.count({ where: { orderId: order.id, recipientId: actors[farmer].id } });
      const before = await notices();
      const replies = await Promise.all([receipt(), receipt()]);
      for (const reply of replies) {
        assert.equal(reply.status, 200);
        const confirmed = reply.data.order.portions.find((p) => p.id === portion.id);
        assert.ok(confirmed.receiptConfirmedAt);
        assert.equal(confirmed.deliveryConfirmedAt, portion.deliveryConfirmedAt);
        assert.equal(confirmed.version, portion.version + 1);
        assert.equal(confirmed.totalCost, '6000.00');
        if (farmer === 'farmer1')
          assert.equal(reply.data.order.portions.find((p) => p.id !== portion.id).receiptConfirmedAt, null);
      }
      assert.equal(await notices(), before + 1);
      if (farmer === 'farmer1') {
        portion = replies[0].data.order.portions.find((p) => p.id === portion.id);
        assert.equal((await advance('completed')).status, 200);
      }
    }
  });

  test('simultaneous final updates complete the order once and allow later receipt', async () => {
    const order = await place(await setup(['300.000', '300.000']));
    const { updatePortionProgress } = await import('../src/services/orders.js');
    const confirmations = [];
    for (const farmer of ['farmer1', 'farmer2']) {
      let portion = (await respond(order, farmer)).data.order.portions[0];
      for (const progress of ['preparing', 'ready_for_collection', 'collected', 'delivered']) {
        portion = (await updatePortionProgress(actors[farmer].id, portion.id, {
          progress, version: portion.version,
        })).portions[0];
      }
      confirmations.push(() => updatePortionProgress(actors[farmer].id, portion.id, {
        progress: 'completed', version: portion.version,
      }));
    }
    const before = (await request(`orders/${order.id}`)).data.order;
    assert.equal(before.status, 'accepted');
    assert.equal(before.completedAt, null);
    const results = await Promise.all(confirmations.map((finish) => finish()));
    assert.ok(results.every((row) => row.status === 'portion_completed'));
    await confirmations[1]();
    const completed = (await request(`orders/${order.id}`)).data.order;
    assert.equal(completed.status, 'completed');
    assert.ok(completed.completedAt);
    assert.ok(completed.portions.every((p) => !p.receiptConfirmedAt));
    assert.equal((await request('orders')).data.orders.find((o) => o.id === order.id).status, 'completed');
    const first = completed.portions[0];
    const receipt = await request(`orders/${order.id}/portions/${first.id}/receipt`, {
      method: 'POST', body: { version: first.version },
    });
    assert.equal(receipt.data.order.completedAt, completed.completedAt);
    assert.equal(await models.Notification.count({ where: {
      orderId: order.id, recipientId: actors.buyer.id, title: 'অর্ডার সম্পন্ন হয়েছে',
    } }), 1);
  });

  test('quotes reserve nothing; confirmation reserves only the individual requested quantity, snapshots details and atomically creates notifications', async () => {
    const set = await setup(),
      quoted = await quote(set);
    await set.listings[0].reload();
    assert.equal(set.listings[0].quantity, '1000.000');
    assert.equal(set.listings[0].reservedQuantity, '0.000');
    assert.equal(quoted.preview.totalQuantity, '600.000');
    const result = await request('orders', {
      method: 'POST',
      body: { quoteToken: quoted.quoteToken, requestId: randomUUID() },
    });
    assert.equal(result.status, 201);
    const order = result.data.order;
    assert.equal(order.totalCost, '12000.00');
    assert.equal(order.pendingQuantity, '600.000');
    assert.equal(order.portions[0].items[0].farmAddress, fixture.farmAddress);
    await set.listings[0].reload();
    assert.equal(set.listings[0].quantity, '400.000');
    assert.equal(set.listings[0].reservedQuantity, '600.000');
    assert.equal(set.listings[0].version, 2);
    assert.equal(await models.Notification.count({ where: { orderId: order.id } }), 2);
    await set.requirement.reload();
    assert.equal(set.requirement.editCount, 0);
    assert.equal(set.requirement.version, 1);
    assert.equal(result.headers.get('cache-control'), 'no-store');
  });
  test('quote and placement enforce approval, ownership, roles, origins and signed selections', async () => {
    const set = await setup(),
      body = { requirementId: set.requirement.id, listingIds: set.listings.map((r) => r.id) };
    assert.equal((await request('orders/quote', { method: 'POST', body, actor: '' })).status, 401);
    for (const actor of ['farmer1', 'admin', 'pending'])
      assert.equal((await request('orders/quote', { method: 'POST', body, actor })).status, 403);
    assert.equal(
      (await request('orders/quote', { method: 'POST', body, actor: 'other' })).status,
      404,
    );
    assert.equal(
      (await request('orders/quote', { method: 'POST', body, origin: 'https://other.example' }))
        .status,
      403,
    );
    const preview = await quote(set);
    assert.equal(
      (
        await request('orders', {
          method: 'POST',
          body: { quoteToken: preview.quoteToken, requestId: randomUUID(), totalCost: '1' },
        })
      ).status,
      422,
    );
    assert.equal(
      (
        await request('orders', {
          method: 'POST',
          body: { quoteToken: preview.quoteToken.slice(0, -1) + '!', requestId: randomUUID() },
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await request('orders', {
          method: 'POST',
          body: { quoteToken: preview.quoteToken, requestId: randomUUID() },
          actor: 'other',
        })
      ).status,
      409,
    );
    await models.BuyerProfile.update({ status: 'pending' }, { where: { userId: actors.buyer.id } });
    assert.equal(
      (
        await request('orders', {
          method: 'POST',
          body: { quoteToken: preview.quoteToken, requestId: randomUUID() },
        })
      ).status,
      403,
    );
    await models.BuyerProfile.update(
      { status: 'approved' },
      { where: { userId: actors.buyer.id } },
    );
    assert.equal((await set.listings[0].reload()).reservedQuantity, '0.000');
  });
  test('stale prices, quantities, requirement edits and closed selections never create or partially reserve an order', async () => {
    for (const change of ['price', 'quantity', 'status', 'requirement']) {
      const set = await setup(['600.000', '400.000'], '1000.000'),
        preview = await quote(set);
      if (change === 'requirement')
        await set.requirement.update({ deliveryAddress: 'অন্য ডেলিভারি গুদাম', version: 2 });
      else
        await set.listings[1].update({
          ...(change === 'price'
            ? { pricePerUnit: '25.00' }
            : change === 'quantity'
              ? { quantity: '300.000' }
              : { status: 'inactive' }),
          version: 2,
        });
      const count = await models.Order.count(),
        notices = await models.Notification.count();
      assert.equal(
        (
          await request('orders', {
            method: 'POST',
            body: { quoteToken: preview.quoteToken, requestId: randomUUID() },
          })
        ).status,
        409,
        change,
      );
      assert.equal(await models.Order.count(), count);
      assert.equal(await models.Notification.count(), notices);
      assert.equal((await set.listings[0].reload()).reservedQuantity, '0.000');
    }
  });
  test('repeated and concurrent retries create one order and one set of notifications; a reused key cannot change selections', async () => {
    const set = await setup(),
      preview = await quote(set),
      requestId = randomUUID(),
      body = { quoteToken: preview.quoteToken, requestId };
    const results = await Promise.all([
      request('orders', { method: 'POST', body }),
      request('orders', { method: 'POST', body }),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 201]);
    assert.equal(results[0].data.order.id, results[1].data.order.id);
    assert.equal(
      await models.Notification.count({ where: { orderId: results[0].data.order.id } }),
      2,
    );
    assert.equal((await set.listings[0].reload()).reservedQuantity, '600.000');
    const other = await quote(await setup());
    assert.equal(
      (
        await request('orders', {
          method: 'POST',
          body: { quoteToken: other.quoteToken, requestId },
        })
      ).status,
      409,
    );
  });
  test('two buyers racing for the same stock cannot oversell or bypass the displayed quote', async () => {
    const set = await setup(),
      other = {
        ...set,
        requirement: await models.PurchaseRequirement.create({
          buyerId: actors.other.id,
          cropName: set.requirement.cropName,
          quantity: '600.000',
          unit: 'kg',
          deliveryAddress: 'অন্য ক্রেতার গুদাম, ঢাকা',
        }),
      };
    const quotes = await Promise.all([quote(set), quote(other, 'other')]);
    const results = await Promise.all(
      quotes.map((preview, i) =>
        request('orders', {
          method: 'POST',
          body: { quoteToken: preview.quoteToken, requestId: randomUUID() },
          actor: i ? 'other' : 'buyer',
        }),
      ),
    );
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
    await set.listings[0].reload();
    assert.equal(set.listings[0].quantity, '400.000');
    assert.equal(set.listings[0].reservedQuantity, '600.000');
  });
  test('collective orders keep one response per distinct farmer; farmers only see and answer their own portions', async () => {
    const set = await setup(['300.000', '300.000', '400.000'], '1000.000', 'buyer', [
        'farmer1',
        'farmer1',
        'farmer2',
      ]),
      order = await place(set);
    assert.equal(order.portions.length, 2);
    assert.equal(
      order.portions.find((p) => p.farmer.phone === actors.farmer1.phone).items.length,
      2,
    );
    const farmer = await request(`orders/${order.id}`, { actor: 'farmer1' });
    assert.equal(farmer.status, 200);
    assert.equal(farmer.data.order.portions.length, 1);
    assert.equal(farmer.data.order.totalQuantity, '600.000');
    assert.equal(JSON.stringify(farmer.data).includes(actors.farmer2.phone), false);
    assert.equal((await request(`orders/${order.id}`, { actor: 'other' })).status, 404);
    assert.equal((await request(`orders/${order.id}`, { actor: 'farmer3' })).status, 404);
    const foreign = order.portions.find((p) => p.farmer.phone === actors.farmer2.phone);
    assert.equal(
      (
        await request(`orders/portions/${foreign.id}/respond`, {
          method: 'POST',
          actor: 'farmer1',
          body: { decision: 'accepted', version: 1 },
        })
      ).status,
      404,
    );
    const before = await models.Notification.count({ where: { orderId: order.id } });
    assert.equal((await respond(order, 'farmer1')).status, 200);
    assert.equal((await respond(order, 'farmer1')).status, 200);
    assert.equal(await models.Notification.count({ where: { orderId: order.id } }), before + 1);
    const own = order.portions.find((p) => p.farmer.phone === actors.farmer1.phone);
    assert.equal(
      (
        await request(`orders/portions/${own.id}/respond`, {
          method: 'POST',
          actor: 'farmer1',
          body: { decision: 'rejected', version: 1 },
        })
      ).status,
      409,
    );
    const buyer = (await request(`orders/${order.id}`)).data.order;
    assert.equal(buyer.acceptedQuantity, '600.000');
    assert.equal(buyer.pendingQuantity, '400.000');
  });
  test('rejection releases all of the farmer lots exactly once; concurrent responses produce accurate buyer totals', async () => {
    const set = await setup(['300.000', '300.000', '400.000'], '1000.000', 'buyer', [
        'farmer1',
        'farmer1',
        'farmer2',
      ]),
      order = await place(set);
    const results = await Promise.all([
      respond(order, 'farmer1', 'rejected'),
      respond(order, 'farmer2', 'accepted'),
    ]);
    assert(results.every((r) => r.status === 200));
    assert.equal((await respond(order, 'farmer1', 'rejected')).status, 200);
    for (const listing of set.listings.slice(0, 2)) {
      await listing.reload();
      assert.equal(listing.quantity, '300.000');
      assert.equal(listing.reservedQuantity, '0.000');
    }
    await set.listings[2].reload();
    assert.equal(set.listings[2].quantity, '0.000');
    assert.equal(set.listings[2].reservedQuantity, '400.000');
    const buyer = (await request(`orders/${order.id}`)).data.order;
    assert.equal(buyer.status, 'partially_accepted');
    assert.equal(buyer.acceptedQuantity, '400.000');
    assert.equal(buyer.rejectedQuantity, '600.000');
    assert.equal(buyer.unfulfilledQuantity, '600.000');
    const notifications = await models.Notification.findAll({
      where: { orderId: order.id, recipientId: actors.buyer.id },
      order: [['createdAt', 'DESC']],
    });
    assert(
      notifications.some(
        (n) => n.message.includes('গৃহীত ৪০০') && n.message.includes('উত্তরের অপেক্ষায় ০'),
      ),
    );
  });
  test('pending answers never expire, accepted quantities stay reserved, and destructive listing changes cannot erase holds', async () => {
    const set = await setup(),
      order = await place(set),
      listing = await set.listings[0].reload();
    await models.OrderPortion.update(
      { createdAt: new Date('2020-01-01') },
      { where: { id: order.portions[0].id }, silent: true },
    );
    assert.equal((await request(`orders/${order.id}`)).data.order.portions[0].status, 'pending');
    assert.equal(
      (
        await request(`farmer/listings/${listing.id}`, {
          method: 'DELETE',
          actor: 'farmer1',
          body: { version: listing.version },
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await request(`farmer/listings/${listing.id}/status`, {
          method: 'PATCH',
          actor: 'farmer1',
          body: { status: 'sold_out', version: listing.version },
        })
      ).status,
      409,
    );
    const input = {
      ...fixture,
      quantity: '400.000',
      cropName: 'লাল আলু',
      retainedPhotos: JSON.stringify(fixture.photoFilenames),
      version: listing.version,
    };
    delete input.photoFilenames;
    await assert.rejects(
      editListing(actors.farmer1.id, listing.id, input),
      (error) => error.status === 409,
    );
    await assert.rejects(
      editListing(actors.farmer1.id, listing.id, {
        ...input,
        cropName: listing.cropName,
        quantity: '999999999.999',
      }),
      (error) => error.status === 422,
    );
    assert.equal((await respond(order, 'farmer1')).status, 200);
    await listing.reload();
    assert.equal(listing.reservedQuantity, '600.000');
  });
  test('order snapshots survive listing price/name edits and requirement deletion; rejection respects a paused listing', async () => {
    const set = await setup(),
      order = await place(set),
      listing = await set.listings[0].reload();
    await listing.update({
      pricePerUnit: '99.00',
      status: 'inactive',
      version: listing.version + 1,
    });
    await set.requirement.destroy();
    const before = (await request(`orders/${order.id}`)).data.order;
    assert.equal(before.totalCost, '12000.00');
    assert.equal(before.requirementId, null);
    assert.equal(before.portions[0].items[0].pricePerUnit, '20.00');
    assert.equal((await respond(order, 'farmer1', 'rejected')).status, 200);
    await listing.reload();
    assert.equal(listing.quantity, '1000.000');
    assert.equal(listing.status, 'inactive');
    assert.equal(
      (
        await request(`farmer/listings/${listing.id}`, {
          method: 'DELETE',
          actor: 'farmer1',
          body: { version: listing.version },
        })
      ).status,
      200,
    );
    const history = (await request(`orders/${order.id}`)).data.order;
    assert.equal(history.portions[0].items[0].listingId, null);
    assert.equal(history.portions[0].items[0].farmAddress, fixture.farmAddress);
  });
  test('notification history, unread counts, mark-read and mark-all are private and idempotent', async () => {
    const set = await setup(),
      order = await place(set);
    const all = await request('notifications', { actor: 'farmer1' });
    assert.equal(all.status, 200);
    assert(all.data.unreadCount > 0);
    const notice = all.data.notifications.find((n) => n.orderId === order.id);
    assert(notice);
    assert.equal(all.headers.get('cache-control'), 'no-store');
    assert.equal(
      (
        await request(`notifications/${notice.id}/read`, {
          method: 'POST',
          body: {},
          actor: 'farmer2',
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await request(`notifications/${notice.id}/read`, {
          method: 'POST',
          body: {},
          actor: 'farmer1',
        })
      ).status,
      200,
    );
    const first = await models.Notification.findByPk(notice.id),
      readTime = first.readAt.getTime();
    assert.equal(
      (
        await request(`notifications/${notice.id}/read`, {
          method: 'POST',
          body: {},
          actor: 'farmer1',
        })
      ).status,
      200,
    );
    assert.equal((await first.reload()).readAt.getTime(), readTime);
    assert.equal(
      (await request('notifications/read-all', { method: 'POST', body: {}, actor: 'farmer1' }))
        .status,
      200,
    );
    assert.equal((await request('notifications/count', { actor: 'farmer1' })).data.unreadCount, 0);
    assert.equal((await request('notifications', { actor: 'admin' })).status, 403);
    assert.equal((await request('notifications', { actor: '' })).status, 401);
    assert.equal(
      (
        await request(`notifications/${notice.id}/read`, {
          method: 'POST',
          body: {},
          actor: 'farmer1',
          origin: 'https://other.example',
        })
      ).status,
      403,
    );
  });
  test('one farm can fill a demand across lots ahead of cheaper multi-farm matches, at the advertised cost', async () => {
    const set = await setup(['65', '60', '35', '35'], '100', 'buyer', [
      'farmer1', 'farmer1', 'farmer2', 'farmer3',
    ]);
    await set.listings[1].update({ pricePerUnit: '500.00', availableDate: '2027-01-01' });
    const path = `buyer/requirements/${set.requirement.id}/combinations`;
    for (const sort of ['recommended', 'price_asc', 'available_asc']) {
      const { data } = await request(`${path}?sort=${sort}`);
      const [first] = data.combinations;
      assert.equal(first.farmerCount, 1);
      assert.equal(first.fulfilment, 'exact');
      assert.equal(first.quantity, '100.000');
    }
    const { data } = await request(path);
    const [match] = data.combinations;
    assert.ok(data.combinations.some((c) => c.farmerCount === 2 && c.fulfilment === 'exact'));
    assert.equal(match.farmerCount, 1);
    assert.equal(match.listings.find((row) => row.id === set.listings[1].id).proposedQuantity, '35.000');
    const order = await place({ ...set, listings: set.listings.slice(0, 2) });
    assert.equal(order.totalQuantity, match.quantity);
    assert.equal(order.totalCost, match.totalCost);
    assert.equal(order.portions.length, 1);
    assert.equal((await set.listings[1].reload()).quantity, '25.000');
  });

  test('partial and exactly 20% excess orders reserve complete collective lots while excessive and inactive selections fail', async () => {
    for (const [quantities, total] of [
      [['350.000', '450.000'], '800.000'],
      [['600.000', '300.000'], '900.000'],
      [['600.000', '600.000'], '1200.000'],
    ]) {
      const set = await setup(quantities, '1000.000'),
        order = await place(set);
      assert.equal(order.totalQuantity, total);
      for (const row of set.listings) {
        await row.reload();
        assert.equal(row.quantity, '0.000');
      }
    }
    for (const lots of [['350.000', '449.999'], ['600.000', '600.001']]) {
      const set = await setup(lots, '1000.000');
      const quote = await request('orders/quote', {
        method: 'POST',
        body: { requirementId: set.requirement.id, listingIds: set.listings.map((row) => row.id) },
      });
      assert.equal(quote.status, 409);
    }
    const inactive = await setup();
    await inactive.requirement.update({ status: 'inactive' });
    assert.equal(
      (
        await request('orders/quote', {
          method: 'POST',
          body: {
            requirementId: inactive.requirement.id,
            listingIds: inactive.listings.map((row) => row.id),
          },
        })
      ).status,
      409,
    );
    const malformed = await request('orders', {
      method: 'POST',
      body: { requestId: randomUUID(), quoteToken: `body.${'ক'.repeat(43)}` },
    });
    assert.equal(malformed.status, 409);
  });
  test('order pagination, private snapshots and list scope omit credentials and other users data', async () => {
    await assert.rejects(
      listOrders({ id: actors.admin.id, role: 'admin' }, {}),
      (error) => error.status === 403,
    );
    await assert.rejects(
      readOrder({ id: actors.admin.id, role: 'admin' }, randomUUID()),
      (error) => error.status === 403,
    );
    const buyer = await request('orders'),
      farmer = await request('orders', { actor: 'farmer1' });
    assert.equal(buyer.status, 200);
    assert.equal(farmer.status, 200);
    assert(buyer.data.orders.length <= 12);
    assert(
      farmer.data.orders.every(
        (o) => o.portions.length === 1 && o.portions[0].farmer.phone === actors.farmer1.phone,
      ),
    );
    for (const data of [buyer.data, farmer.data])
      for (const key of [
        'passwordHash',
        'nid',
        'email',
        'requestHash',
        'requestId',
        'buyerId',
        'farmerId',
      ])
        assert(!JSON.stringify(data).includes(`"${key}"`));
    assert.equal((await request('orders?page=100')).data.orders.length, 0);
    assert.equal((await request('orders?buyerId=someone')).status, 422);
    assert.equal((await request('orders/not-an-id')).status, 404);
  });
  test('admin panel enforces role, moderation, account access and category membership across the marketplace', async () => {
    const admin = (path, method = 'GET', body) => request('admin/' + path, { actor: 'admin', method, body });
    const set = await setup();
    const listing = set.listings[0];
    await listing.update({ cropId: 'potato' });
    await set.requirement.update({ cropId: 'potato' });
    for (const section of ['overview', 'users', 'listings', 'requirements', 'orders', 'categories']) {
      assert.equal((await request('admin/' + section, { actor: 'farmer1' })).status, 403);
      const result = await admin(section);
      assert.equal(result.status, 200, JSON.stringify(result.data));
    }
    const filterPath = 'listings?' + new URLSearchParams({
      q: listing.cropName, filter: 'active', crop: 'potato', unit: 'kg', district: listing.district, visibility: 'visible',
    });
    assert.equal((await admin(filterPath)).data.records[0].id, listing.id);
    assert.equal((await admin(filterPath + '&to=2000-01-01')).data.total, 0);
    assert.equal((await admin('listings?from=2026-11-02&to=2026-11-01')).status, 422);
    assert.equal((await admin('users?from=2026-02-30')).status, 422);
    assert.equal((await admin('orders?mode=invalid')).status, 422);
    assert.equal((await admin('users?crop=potato')).status, 422);
    assert.equal((await admin('requirements?crop=potato&unit=kg&q=' + encodeURIComponent(listing.cropName))).data.total, 1);
    const report = await admin('overview?days=7');
    assert.ok(report.data.totals.farmers >= 3);
    assert.equal(report.data.report.days, 7);
    const farmers = (await admin('users?filter=farmer')).data.records;
    assert.ok(farmers.length && farmers.every(row => row.role === 'farmer' && !('passwordHash' in row)));
    const saved = await admin('categories', 'POST', { name: 'কন্দ', cropIds: ['potato'] });
    assert.equal(saved.status, 201, JSON.stringify(saved.data));
    const category = saved.data.category;
    const market = () => request('marketplace/listings?category=' + category.id);
    assert.ok((await market()).data.listings.some(row => row.id === listing.id));
    const moderation = 'listings/' + listing.id + '/visibility';
    assert.equal((await admin(moderation, 'PATCH', { hidden: true, version: listing.version })).status, 200);
    assert.equal((await request('marketplace/listings/' + listing.id)).status, 404);
    const quoteRequest = () => request('orders/quote', { method: 'POST',
      body: { requirementId: set.requirement.id, listingIds: [listing.id] } });
    assert.equal((await quoteRequest()).status, 409);
    assert.equal((await admin(moderation, 'PATCH', { hidden: false, version: listing.version })).status, 409);
    await listing.reload();
    assert.equal((await admin(moderation, 'PATCH', { hidden: false, version: listing.version })).status, 200);
    assert.equal((await quoteRequest()).status, 200);
    const change = { name: 'শস্য', cropIds: ['corn'], version: category.version };
    assert.equal((await admin('categories/' + category.id, 'PUT', change)).status, 200);
    assert.ok(!(await market()).data.listings.some(row => row.id === listing.id));
    assert.equal((await admin('categories/' + category.id, 'DELETE', { version: 2 })).status, 200);
    const access = 'users/' + actors.farmer1.id + '/access';
    assert.equal((await admin(access, 'PATCH', { blocked: true })).status, 200);
    assert.equal((await request('orders', { actor: 'farmer1' })).status, 401);
    assert.equal((await request('marketplace/listings/' + listing.id)).status, 404);
    assert.equal((await quoteRequest()).status, 409);
    assert.equal((await admin(access, 'PATCH', { blocked: false })).status, 200);
    assert.equal((await request('orders', { actor: 'farmer1' })).status, 401);
    assert.equal((await request('marketplace/listings/' + listing.id)).status, 200);
    assert.equal((await admin('users/' + actors.admin.id + '/access', 'PATCH', { blocked: true })).status, 404);
  });

  test('farmer insights enforce ownership, suppress small groups and normalize district sales from snapshots', async () => {
    const key = env.gemini.apiKey;
    env.gemini.apiKey = '';
    try {
      cookies.farmer1 = `fieldbridge_session=${(await newSession(actors.farmer1.id)).token}`;
      const farmers = ['farmer1', 'farmer2', 'farmer3'].map(name => actors[name].id);
      const buyers = ['buyer', 'other', 'pending'].map(name => actors[name].id);
      await models.BuyerProfile.update({ status: 'approved' }, { where: { userId: buyers[2] } });
      const crop = { cropId: 'corn', cropName: 'ভুট্টা' };
      const listing = await models.CropListing.create({ ...fixture, ...crop, farmerId: farmers[0], unit: 'ton',
        quantity: '0.25', pricePerUnit: '30500' });
      const url = 'farmer/listings/' + listing.id + '/market-insights';
      const read = actor => request(url, { method: 'POST', actor });
      assert.equal((await read(null)).status, 401);
      assert.equal((await read('buyer')).status, 403);
      assert.equal((await read('farmer2')).status, 404);
      const { farmerMarketReport } = await import('../src/services/farmer-insights.js');
      assert.equal((await farmerMarketReport(farmers[0], listing.id)).sales, 'none');
      const hidden = await read('farmer1');
      assert.equal(hidden.status, 200, JSON.stringify(hidden.data));
      assert.equal(hidden.data.report.stock, 'insufficient');
      assert.equal(hidden.data.report.price, 'insufficient');
      assert.equal(hidden.data.report.figures.stock, null);
      assert.equal(hidden.data.report.figures.priceBand, null);
      assert.equal(hidden.headers.get('cache-control'), 'no-store');
      const moreStock = await models.CropListing.bulkCreate([
        { ...fixture, ...crop, farmerId: farmers[1], quantity: '200' },
        { ...fixture, cropId: null, cropName: 'maize', farmerId: farmers[2], quantity: '50', district: 'Bogra' },
        { ...fixture, ...crop, farmerId: farmers[2], hiddenByAdmin: true },
        { ...fixture, ...crop, farmerId: farmers[2], unit: 'piece' },
        { ...fixture, ...crop, farmerId: farmers[1], district: 'রংপুর' },
      ]);
      const demand = { ...crop, quantity: '10', unit: 'kg', deliveryAddress: 'PRIVATE_ADDRESS, বগুড়া' };
      await models.PurchaseRequirement.create({ ...demand, buyerId: buyers[0] });
      assert.equal((await read('farmer1')).data.report.demand, 'insufficient');
      await models.PurchaseRequirement.bulkCreate([
        { ...demand, buyerId: buyers[1], deliveryAddress: 'market, Bogra District' },
        { ...demand, buyerId: buyers[2], unit: 'ton', quantity: '0.02', deliveryAddress: 'গুদাম, বগুড়া-৫৮০০' },
        { ...demand, buyerId: buyers[1], quantity: '999', deliveryAddress: 'বগুড়া রোড, রংপুর' },
        { ...demand, buyerId: buyers[2], quantity: '999', deliveryAddress: 'শুধু গুদাম' },
        { ...demand, buyerId: buyers[2], status: 'fulfilled' }, { ...demand, buyerId: buyers[1], unit: 'piece' },
      ]);
      async function sale(i, ageDays, overrides = {}) {
        const order = await models.Order.create({ buyerId: buyers[i % 3], requestId: randomUUID(), requestHash: 'hash',
          mode: 'individual', snapshot: {}, completedAt: new Date(Date.now() - ageDays * 86400000),
          totalQuantity: '10', totalCost: '237' });
        const portion = await models.OrderPortion.create({ farmerId: farmers[i % 3], orderId: order.id,
          progress: 'completed', status: 'accepted', snapshot: {}, quantity: '10', totalCost: '237' });
        await models.OrderItem.create({ portionId: portion.id, quantity: i % 2 ? '0.01' : '10', subtotal: '237',
          snapshot: { ...crop, unit: i % 2 ? 'ton' : 'kg', district: 'Bogra', farmerPhone: 'PRIVATE_PHONE', ...overrides } });
      }
      for (let i = 0; i < 4; i++) await sale(i, 1);
      for (let i = 0; i < 3; i++) await sale(i, 10);
      assert.equal((await farmerMarketReport(farmers[0], listing.id)).price, 'insufficient');
      assert.equal((await read('farmer1')).data.report.price, 'insufficient');
      await sale(4, 1, { cropId: null, cropName: 'maize' });
      await sale(2, 1, { district: 'রংপুর' });
      await sale(1, 1, { unit: 'piece' });
      await sale(0, 20);
      const response = await read('farmer1');
      assert.equal(response.status, 200);
      const { report, summary } = response.data;
      assert.equal(report.demand, 'active');
      assert.equal(report.stock, 'available');
      assert.equal(report.balance, 'moreStock');
      assert.equal(report.sales, 'active');
      assert.equal(report.price, 'above');
      assert.ok(!('prior' in report));
      assert.deepEqual(report.figures, {
        unit: 'kg', demand: { records: 3, people: 3, quantity: 40 },
        stock: { records: 3, people: 3, quantity: 500 }, completed: { orders: 5, quantity: 50 },
        ownPrice: 30.5, priceBand: { low: 20, high: 25 },
      });
      assert.equal(summary.curatedByAi, false);
      assert.doesNotMatch(JSON.stringify(response.data), /PRIVATE|farmerId|buyerId|snapshot/);
      // Multiple orders from one participant must not unlock a price or volume.
      for (let i = 0; i < 5; i++) await sale(0, 1, { unit: 'piece' });
      const pieces = await farmerMarketReport(farmers[2], moreStock[3].id);
      assert.equal(pieces.stock, 'insufficient');
      assert.equal(pieces.sales, 'insufficient');
      assert.equal(pieces.price, 'insufficient');
      assert.equal(pieces.demand, 'insufficient');
      assert.equal(pieces.figures.completed, null);
      assert.equal(pieces.figures.demand, null);
    } finally {
      env.gemini.apiKey = key;
      await models.BuyerProfile.update({ status: 'pending' }, { where: { userId: actors.pending.id } });
    }
  });
}
