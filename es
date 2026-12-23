set -e
mkdir -p server/src
cat > server/src/config.js <<'EOF_0'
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
EOF_0
mkdir -p server/src
cat > server/src/db.js <<'EOF_1'
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { config } from './config.js';

const HOSPITALS_DDL = `
  CREATE TABLE IF NOT EXISTS hospitals (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL,
    plan        TEXT NOT NULL DEFAULT 'trial' CHECK (plan IN ('trial','pro')),
    valid_until TEXT,              -- YYYY-MM-DD, NULL = muddatsiz
    max_doctors INTEGER,           -- NULL = cheksiz
    max_patients INTEGER,          -- NULL = cheksiz
    active      INTEGER NOT NULL DEFAULT 1,
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );`;

const USERS_DDL = (name) => `
  CREATE TABLE ${name} (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    role          TEXT NOT NULL CHECK (role IN ('owner','admin','doctor','patient')),
    hospital_id   INTEGER REFERENCES hospitals(id) ON DELETE CASCADE,
    login         TEXT NOT NULL UNIQUE,
    name          TEXT NOT NULL,
    phone         TEXT,
    specialty     TEXT,
    password_hash TEXT NOT NULL,
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
  );`;

const REST_DDL = `
  CREATE TABLE IF NOT EXISTS patients (
    user_id       INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    doctor_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    disease_level TEXT NOT NULL CHECK (disease_level IN ('yengil','orta','ogir')),
    medicine      TEXT NOT NULL,
    time          TEXT NOT NULL,
    diet          TEXT NOT NULL DEFAULT '',
    taken_on      TEXT
  );
  CREATE TABLE IF NOT EXISTS reviews (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    doctor_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    rating     INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment    TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_users_hospital ON users(hospital_id);
  CREATE INDEX IF NOT EXISTS idx_patients_doctor ON patients(doctor_id);
  CREATE INDEX IF NOT EXISTS idx_reviews_doctor ON reviews(doctor_id);`;

export const todayStr = () => new Date().toISOString().slice(0, 10);
export const addDaysStr = (days, from = todayStr()) => {
  const d = new Date(from + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

// Eski (bitta umumiy admin) bazani ko'p kasalxonali tuzilmaga o'tkazish
function migrateV1(db) {
  db.pragma('foreign_keys = OFF');
  db.transaction(() => {
    db.exec(HOSPITALS_DDL);
    const hasTenants = db.prepare("SELECT 1 FROM users WHERE role IN ('doctor','patient') LIMIT 1").get();
    let hid = null;
    if (hasTenants) {
      hid = db.prepare("INSERT INTO hospitals (name, plan, valid_until) VALUES ('Demo kasalxona', 'trial', ?)")
        .run(addDaysStr(config.trialDays)).lastInsertRowid;
    }
    db.exec(USERS_DDL('users_new'));
    db.prepare(`INSERT INTO users_new (id, role, hospital_id, login, name, phone, specialty, password_hash, created_at)
      SELECT id, CASE WHEN role = 'admin' THEN 'owner' ELSE role END,
             CASE WHEN role IN ('doctor','patient') THEN ? ELSE NULL END,
             login, name, phone, specialty, password_hash, created_at FROM users`).run(hid);
    db.exec('DROP TABLE users; ALTER TABLE users_new RENAME TO users;');
  })();
  db.pragma('foreign_keys = ON');
  console.log('[db] Eski baza ko\'p kasalxonali tuzilmaga o\'tkazildi.');
}

export function openDb(file = config.dbPath) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  const cols = db.prepare('PRAGMA table_info(users)').all();
  if (cols.length && !cols.some((c) => c.name === 'hospital_id')) migrateV1(db);

  db.exec(HOSPITALS_DDL);
  if (!cols.length) db.exec(USERS_DDL('users'));
  db.exec(REST_DDL);
  return db;
}

export function randomDigits(n) {
  return String(crypto.randomInt(0, 10 ** n)).padStart(n, '0');
}

export const newPassword = () => crypto.randomBytes(6).toString('base64url');

export function ensureOwner(db) {
  const exists = db.prepare("SELECT 1 FROM users WHERE role='owner' LIMIT 1").get();
  if (exists) return;
  let password = config.ownerPassword;
  let generated = false;
  if (!password) { password = crypto.randomBytes(9).toString('base64url'); generated = true; }
  db.prepare('INSERT INTO users (role, login, name, password_hash) VALUES (?,?,?,?)')
    .run('owner', config.ownerLogin, 'Platforma egasi', bcrypt.hashSync(password, 12));
  console.log(`[owner] Yaratildi. Login: ${config.ownerLogin}`);
  if (generated) console.log(`[owner] Parol (faqat hozir ko'rsatiladi, saqlab oling): ${password}`);
}
EOF_1
mkdir -p server/src
cat > server/src/plan.js <<'EOF_2'
import { todayStr } from './db.js';

export const isExpired = (h) => h.valid_until != null && h.valid_until < todayStr();

export const daysLeft = (h) =>
  h.valid_until == null ? null : Math.max(0, Math.round((Date.parse(h.valid_until + 'T00:00:00Z') - Date.parse(todayStr() + 'T00:00:00Z')) / 864e5));

export function usage(db, hospitalId) {
  const c = (role) => db.prepare('SELECT COUNT(*) c FROM users WHERE hospital_id = ? AND role = ?').get(hospitalId, role).c;
  return { doctors: c('doctor'), patients: c('patient') };
}

export function publicHospital(db, h) {
  return {
    id: h.id, name: h.name, plan: h.plan, active: !!h.active,
    validUntil: h.valid_until, daysLeft: daysLeft(h), expired: isExpired(h),
    maxDoctors: h.max_doctors, maxPatients: h.max_patients,
    usage: usage(db, h.id),
  };
}

// Yangi shifokor/bemor qo'shishdan oldin tarif va limitni tekshirish. Xato bo'lsa matn qaytaradi.
export function limitError(db, h, kind) {
  if (!h.active) return 'Kasalxona hisobi o\'chirilgan';
  if (isExpired(h)) return 'Tarif muddati tugagan. Davom etish uchun Pro tarifga o\'ting';
  const max = kind === 'doctors' ? h.max_doctors : h.max_patients;
  if (max != null && usage(db, h.id)[kind] >= max) {
    return `${kind === 'doctors' ? 'Shifokorlar' : 'Bemorlar'} limiti (${max}) to'ldi. Pro tarifga o'ting`;
  }
  return null;
}
EOF_2
mkdir -p server/src
cat > server/src/auth.js <<'EOF_3'
import jwt from 'jsonwebtoken';
import { config } from './config.js';

export const signToken = (user) =>
  jwt.sign({ sub: user.id, role: user.role }, config.jwtSecret, { expiresIn: '12h' });

export function authRequired(db, ...roles) {
  return (req, res, next) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Kirish talab qilinadi' });
    try {
      const payload = jwt.verify(token, config.jwtSecret);
      const user = db.prepare('SELECT id, role, hospital_id, login, name, phone, specialty FROM users WHERE id = ?').get(payload.sub);
      if (!user) return res.status(401).json({ error: 'Foydalanuvchi topilmadi' });
      if (roles.length && !roles.includes(user.role)) return res.status(403).json({ error: 'Ruxsat yo\'q' });
      if (user.role !== 'owner') {
        const hospital = db.prepare('SELECT * FROM hospitals WHERE id = ?').get(user.hospital_id);
        if (!hospital) return res.status(401).json({ error: 'Kasalxona topilmadi' });
        if (!hospital.active) return res.status(403).json({ error: 'Kasalxona hisobi to\'xtatilgan. Administrator bilan bog\'laning' });
        req.hospital = hospital;
      }
      req.user = user;
      next();
    } catch {
      res.status(401).json({ error: 'Sessiya tugagan, qaytadan kiring' });
    }
  };
}
EOF_3
mkdir -p server/src
cat > server/src/app.js <<'EOF_4'
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config.js';
import authRoutes from './routes/auth.js';
import ownerRoutes from './routes/owner.js';
import adminRoutes from './routes/admin.js';
import doctorRoutes from './routes/doctor.js';
import patientRoutes from './routes/patient.js';

export function createApp(db) {
  const app = express();
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cors({ origin: config.corsOrigins }));
  app.use(express.json({ limit: '50kb' }));

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/auth', authRoutes(db));
  app.use('/api/owner', ownerRoutes(db));
  app.use('/api/admin', adminRoutes(db));
  app.use('/api/doctor', doctorRoutes(db));
  app.use('/api/patient', patientRoutes(db));

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Topilmadi' }));

  // Agar frontend yig'ilgan bo'lsa (npm run build), uni shu serverning o'zi ham tarqatadi
  const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../dist');
  if (fs.existsSync(path.join(dist, 'index.html'))) {
    app.use(express.static(dist));
    app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    console.error(err);
    res.status(500).json({ error: 'Server xatosi' });
  });
  return app;
}
EOF_4
mkdir -p server/src
cat > server/src/index.js <<'EOF_5'
import { config } from './config.js';
import { openDb, ensureOwner } from './db.js';
import { createApp } from './app.js';

const db = openDb();
ensureOwner(db);
createApp(db).listen(config.port, () => console.log(`Sog'lom Mahalla API: http://localhost:${config.port}`));
EOF_5
echo "u1 tayyor"

