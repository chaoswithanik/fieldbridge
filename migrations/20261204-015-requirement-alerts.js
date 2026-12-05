import { DataTypes } from 'sequelize';
import { env } from '../src/config/env.js';

const table = (name) => env.database.tablePrefix + name;
const notices = table('notifications');
const jobs = table('requirement_match_jobs');
const requirementConstraint = `${notices}_requirement_id_foreign_idx`;
const reference = (name, allowNull = false) => ({
  type: DataTypes.UUID, allowNull, references: { model: table(name), key: 'id' },
  onDelete: 'CASCADE', onUpdate: 'CASCADE',
});

export async function up({ context: query }) {
  const columns = await query.describeTable(notices);
  if (!columns.order_id.allowNull)
    await query.changeColumn(notices, 'order_id', { type: DataTypes.UUID, allowNull: true });
  if (!columns.requirement_id) {
    await query.addColumn(notices, 'requirement_id', { type: DataTypes.UUID, allowNull: true });
    await query.addConstraint(notices, {
      fields: ['requirement_id'],
      type: 'foreign key',
      name: requirementConstraint,
      references: { table: table('purchase_requirements'), field: 'id' },
      onDelete: 'CASCADE', onUpdate: 'CASCADE',
    });
  }
  if (!columns.match_key)
    await query.addColumn(notices, 'match_key', { type: DataTypes.STRING(64), allowNull: true, unique: true });
  await query.createTable(jobs, {
    id: { type: DataTypes.UUID, primaryKey: true },
    requirement_id: reference('purchase_requirements'),
    listing_id: reference('crop_listings'),
    available_at: { type: DataTypes.DATE, allowNull: false },
  }, { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' });
  if (!(await query.showIndex(jobs)).some(index => index.name === 'match_jobs_due'))
    await query.addIndex(jobs, ['available_at', 'id'], { name: 'match_jobs_due' });
}

export async function down({ context: query }) {
  await query.dropTable(jobs);
  await query.bulkDelete(notices, { order_id: null });
  await query.removeColumn(notices, 'match_key');
  await query.removeConstraint(notices, requirementConstraint);
  await query.removeColumn(notices, 'requirement_id');
  await query.changeColumn(notices, 'order_id', { type: DataTypes.UUID, allowNull: false });
}
