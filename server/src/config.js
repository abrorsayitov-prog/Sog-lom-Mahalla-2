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

export const config = {
  port: Number(process.env.PORT) || 5000,
  jwtSecret: secret,
  adminLogin: process.env.ADMIN_LOGIN || 'admin',
  adminPassword: process.env.ADMIN_PASSWORD || '',
  corsOrigins: (process.env.CORS_ORIGIN || 'http://localhost:5173').split(',').map(s => s.trim()),
  dbPath: process.env.DB_PATH || './data/mahalla.db',
};
