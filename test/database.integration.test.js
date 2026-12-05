import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

if (process.env.AUTH_INTEGRATION !== '1') {
  test('database migration integration tests (npm run test:integration)', { skip: true }, () => {});
} else {
  if (!/^fb_test_[a-f0-9]{12}_$/.test(process.env.AUTH_TEST_TABLE_PREFIX || ''))
    throw new Error('Isolated test tables required.');
  const { sequelize } = await import('../src/config/database.js');
  const { models } = await import('../src/models/index.js');
  const { migrationRunner } = await import('../src/config/migrations.js');
  const migrations = migrationRunner(sequelize);
  let buyer, farmer;

  before(async () => { await migrations.up(); });
  after(async () => { await sequelize.close(); });

  test('the schema rolls back and reapplies with foreign keys on added columns', async () => {
    const applied = await migrations.executed();
    assert(applied.length > 0);
    assert.equal((await migrations.down({ to: 0 })).length, applied.length);
    assert.equal((await migrations.up()).length, applied.length);
    assert.equal((await migrations.up()).length, 0);
    buyer = await models.User.create({
      role: 'buyer', fullName: 'Migration buyer', phone: '01700000401', passwordHash: 'unused',
    });
    farmer = await models.User.create({
      role: 'farmer', fullName: 'Migration farmer', phone: '01700000402', passwordHash: 'unused',
      phoneVerifiedAt: new Date(),
    });
  });

  test('requirement notifications reject missing parents and cascade when the requirement is deleted', async () => {
    const notice = { recipientId: buyer.id, title: 'Test match', message: 'Test requirement match' };
    await assert.rejects(
      models.Notification.create({ ...notice, requirementId: randomUUID() }),
      { name: 'SequelizeForeignKeyConstraintError' },
    );
    const requirement = await models.PurchaseRequirement.create({
      buyerId: buyer.id, cropName: 'আলু', quantity: '1.000', unit: 'kg', deliveryAddress: 'ঢাকা',
    });
    const saved = await models.Notification.create({ ...notice, requirementId: requirement.id });
    await requirement.destroy();
    assert.equal(await models.Notification.findByPk(saved.id), null);
  });

  test('replacement portions reject missing parents and prevent deleting a referenced replacement', async () => {
    const order = await models.Order.create({
      buyerId: buyer.id, requestId: randomUUID(), requestHash: 'a'.repeat(64), mode: 'individual',
      snapshot: {}, totalQuantity: '1.000', totalCost: '10.00',
    });
    const portion = {
      orderId: order.id, farmerId: farmer.id, snapshot: {}, quantity: '1.000', totalCost: '10.00',
    };
    await assert.rejects(
      models.OrderPortion.create({ ...portion, replacementId: randomUUID() }),
      { name: 'SequelizeForeignKeyConstraintError' },
    );
    const replacement = await models.OrderReplacement.create({
      orderId: order.id, buyerId: buyer.id, requestId: randomUUID(), requestHash: 'b'.repeat(64),
    });
    await models.OrderPortion.create({ ...portion, replacementId: replacement.id });
    await assert.rejects(replacement.destroy(), { name: 'SequelizeForeignKeyConstraintError' });
  });
}
