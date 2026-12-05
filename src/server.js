import { startMatchWorker } from './services/requirement-alerts.js';
import { restoreDemoPhotos } from './services/demo-photos.js';
import { app } from './app.js';
import { env } from './config/env.js';
import { sequelize, isDatabaseConfigured } from './config/database.js';

let stopMatchWorker;
let demoPhotoRepair;
const server = app.listen(env.port, env.host, (error) => {
  if (error) return;
  if (isDatabaseConfigured) stopMatchWorker = startMatchWorker();
  if (isDatabaseConfigured && env.demo.enabled) {
    demoPhotoRepair = restoreDemoPhotos()
      .then(result => console.log('Demo crop photo repair:', result))
      .catch(error => console.error('Demo crop photo repair failed:', error.name,
        error.original?.code ?? error.code ?? ''));
  }
  console.log(`ফিল্ডব্রিজ সার্ভার: http://${env.host}:${env.port}`);
  if (!isDatabaseConfigured) {
    console.log('ডেটাবেস এখনো কনফিগার করা হয়নি। .env যোগ করে npm run db:check চালান।');
  }
});

server.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE' ? 'পোর্টটি ব্যবহার হচ্ছে। PORT পরিবর্তন করুন।' : 'সার্ভার চালু করা যায়নি।');
  process.exitCode = 1;
});

let closing = false;
function shutdown() {
  if (closing) return;
  closing = true;
  const timeout = setTimeout(() => process.exit(1), 10000);
  timeout.unref();
  server.close(async () => {
    try {
      await stopMatchWorker?.();
      await demoPhotoRepair;
      await sequelize?.close();
    } finally {
      clearTimeout(timeout);
    }
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
