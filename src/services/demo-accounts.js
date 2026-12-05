import { readFile } from 'node:fs/promises';
import { Op } from 'sequelize';
import { env } from '../config/env.js';
import { models } from '../models/index.js';
import { AppError } from '../lib/errors.js';
import { demoIdentities } from '../lib/demo-identities.js';
import { verifyPassword } from '../lib/crypto.js';

const passwordFile = new URL('../../uploads/demo-login.txt', import.meta.url);
const unavailable = () => new AppError(503,
  'ডেমো অ্যাকাউন্ট এখন প্রস্তুত নয়। কিছুক্ষণ পরে আবার চেষ্টা করুন।');

async function demoPassword() {
  let password = env.demo.password;
  if (!password) {
    try { password = (await readFile(passwordFile, 'utf8')).trim(); }
    catch { throw unavailable(); }
  }
  if (password.length < 12 || password.length > 128) throw unavailable();
  return password;
}

function identityWhere(identity) {
  return { email: identity.identifier, phone: identity.phone, role: identity.role,
    blocked: false, ...(identity.id ? { id: identity.id } : {}) };
}

export async function listDemoAccounts() {
  await demoPassword();
  const rows = await models.User.findAll({
    where: { [Op.or]: demoIdentities.map(identityWhere) },
    attributes: ['id', 'email', 'phone', 'role', 'fullName', 'phoneVerifiedAt'],
    include: [
      { model: models.FarmerProfile, as: 'farmerProfile', attributes: ['district'] },
      { model: models.BuyerProfile, as: 'buyerProfile', attributes: ['businessName'] },
    ],
  });
  return demoIdentities.flatMap(identity => {
    const user = rows.find(row => row.email === identity.identifier && row.phone === identity.phone &&
      row.role === identity.role && (!identity.id || row.id === identity.id));
    if (!user || (user.role === 'farmer' && (!user.farmerProfile || !user.phoneVerifiedAt)) ||
        (user.role === 'buyer' && !user.buyerProfile)) return [];
    return [{ key: identity.key, role: user.role, name: user.fullName,
      detail: user.farmerProfile?.district ?? user.buyerProfile?.businessName ?? '' }];
  });
}

export async function demoCredentials(key) {
  const identity = demoIdentities.find(account => account.key === key);
  if (!identity) throw new AppError(404, 'এই ডেমো অ্যাকাউন্ট পাওয়া যায়নি।');
  const user = await models.User.unscoped().findOne({
    where: identityWhere(identity), attributes: ['passwordHash'],
  });
  if (!user) throw new AppError(404, 'এই ডেমো অ্যাকাউন্ট পাওয়া যায়নি।');
  const password = await demoPassword();
  // Never publish a configured password unless it still belongs to this seed account.
  if (!await verifyPassword(password, user.passwordHash)) throw unavailable();
  return { identifier: identity.identifier, password };
}
