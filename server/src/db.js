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
