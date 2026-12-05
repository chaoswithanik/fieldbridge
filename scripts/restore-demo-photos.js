import { sequelize } from '../src/config/database.js';
import { restoreDemoPhotos } from '../src/services/demo-photos.js';

try {
  if (!sequelize) throw new Error('Configure the backend database connection first.');
  await sequelize.authenticate();
  console.log('Demo crop photo repair:', await restoreDemoPhotos());
} catch (error) {
  console.error('Demo crop photo repair failed:', error.name, error.original?.code ?? error.code ?? '');
  process.exitCode = 1;
} finally {
  await sequelize?.close();
}
