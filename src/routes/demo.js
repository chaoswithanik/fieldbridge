import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import { sequelize } from '../config/database.js';
import { AppError } from '../lib/errors.js';
import { listDemoAccounts, demoCredentials } from '../services/demo-accounts.js';

export const demoRouter = Router();
demoRouter.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (!env.demo.enabled) throw new AppError(404, 'ডেমো অ্যাকাউন্ট চালু নেই।');
  if (req.get('origin') !== env.clientOrigin)
    throw new AppError(403, 'অনুমোদিত ওয়েবসাইট থেকে আবার চেষ্টা করুন।');
  if (!sequelize) throw new AppError(503, 'অ্যাকাউন্ট সেবা এখন প্রস্তুত নয়।');
  next();
});
demoRouter.use(rateLimit({
  windowMs: 60000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({
    success: false, message: 'অল্প সময়ে অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।',
  }),
}));
demoRouter.post('/accounts', async (_req, res) => {
  res.json({ success: true, accounts: await listDemoAccounts() });
});
demoRouter.post('/accounts/:key', async (req, res) => {
  res.json({ success: true, ...await demoCredentials(req.params.key) });
});
