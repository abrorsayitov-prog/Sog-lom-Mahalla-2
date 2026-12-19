import 'dotenv/config';
import crypto from 'node:crypto';

const isProd = process.env.NODE_ENV === 'production';
let secret = process.env.JWT_SECRET;
if (!secret || secret.length < 32) {
  if (isProd) {
    console.error('JWT_SECRET kamida 32 belgidan iborat bo\'lishi shart (production).');
    process.exit(1);
  }
  secret = crypto.randomBytes(48).toString('hex');
  console.warn('[ogohlantirish] JWT_SECRET berilmagan: vaqtinchalik kalit ishlatilmoqda, server qayta ishga tushsa tokenlar bekor bo\'ladi.');
}

const num = (v, d) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);

export const config = {
  port: num(process.env.PORT, 5000),
  jwtSecret: secret,
  // Eski ADMIN_LOGIN / ADMIN_PASSWORD nomlari ham qabul qilinadi
  ownerLogin: process.env.OWNER_LOGIN || process.env.ADMIN_LOGIN || 'owner',
  ownerPassword: process.env.OWNER_PASSWORD || process.env.ADMIN_PASSWORD || '',
  trialDays: num(process.env.TRIAL_DAYS, 30),
  trialMaxDoctors: num(process.env.TRIAL_MAX_DOCTORS, 3),
  trialMaxPatients: num(process.env.TRIAL_MAX_PATIENTS, 30),
  corsOrigins: (process.env.CORS_ORIGIN || 'http://localhost:5173').split(',').map(s => s.trim()),
  dbPath: process.env.DB_PATH || './data/mahalla.db',
};
