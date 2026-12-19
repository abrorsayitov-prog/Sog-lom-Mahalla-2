import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { config } from './config.js';

export function openDb(file = config.dbPath) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      role          TEXT NOT NULL CHECK (role IN ('admin','doctor','patient')),
      login         TEXT NOT NULL UNIQUE,          -- admin: login, doctor: telefon, patient: PAT-XXXX
      name          TEXT NOT NULL,
      phone         TEXT,
      specialty     TEXT,
      password_hash TEXT NOT NULL,
      created_at    TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS patients (
      user_id       INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      doctor_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      disease_level TEXT NOT NULL CHECK (disease_level IN ('yengil','orta','ogir')),
      medicine      TEXT NOT NULL,
      time          TEXT NOT NULL,
      diet          TEXT NOT NULL DEFAULT '',
      taken_on      TEXT                              -- oxirgi "ichdim" sanasi (YYYY-MM-DD)
    );
    CREATE TABLE IF NOT EXISTS reviews (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      doctor_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      rating     INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      comment    TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_patients_doctor ON patients(doctor_id);
    CREATE INDEX IF NOT EXISTS idx_reviews_doctor ON reviews(doctor_id);
  `);
  return db;
}

export function randomDigits(n) {
  return String(crypto.randomInt(0, 10 ** n)).padStart(n, '0');
}

export function ensureAdmin(db) {
  const exists = db.prepare("SELECT 1 FROM users WHERE role='admin' LIMIT 1").get();
  if (exists) return;
  let password = config.adminPassword;
  let generated = false;
  if (!password) {
    password = crypto.randomBytes(9).toString('base64url');
    generated = true;
  }
  db.prepare('INSERT INTO users (role, login, name, password_hash) VALUES (?,?,?,?)')
    .run('admin', config.adminLogin, 'Bosh Admin', bcrypt.hashSync(password, 12));
  console.log(`[admin] Yaratildi. Login: ${config.adminLogin}`);
  if (generated) console.log(`[admin] Parol (faqat hozir ko'rsatiladi, saqlab oling): ${password}`);
}

export const todayStr = () => new Date().toISOString().slice(0, 10);
