import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';

const db = openDb(':memory:');
db.prepare('INSERT INTO users (role, login, name, password_hash) VALUES (?,?,?,?)').run('owner', 'owner', 'Egasi', bcrypt.hashSync('ownerpass', 4));
const server = createApp(db).listen(0);
const base = `http://localhost:${server.address().port}/api`;
test.after(() => server.close());

const call = async (p, { method = 'GET', token, body } = {}) => {
  const res = await fetch(base + p, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json() };
};
const login = (l, p) => call('/auth/login', { method: 'POST', body: { login: l, password: p } });

let ownerToken;
test.before(async () => { ownerToken = (await login('owner', 'ownerpass')).data.token; });

const makeHospital = async (name, adminLogin, extra = {}) => {
  const r = await call('/owner/hospitals', { method: 'POST', token: ownerToken, body: { name, adminLogin, ...extra } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  const a = await login(adminLogin, r.data.credentials.password);
  return { id: r.data.hospital.id, adminToken: a.data.token, hospital: r.data.hospital };
};
const makeDoctor = async (adminToken, phone) => {
  const d = await call('/admin/doctors', { method: 'POST', token: adminToken, body: { name: 'Dr', specialty: 'Terapevt', phone } });
  assert.equal(d.status, 201, JSON.stringify(d.data));
  return (await login(d.data.credentials.login, d.data.credentials.password)).data.token;
};

test('to\'liq oqim: egasi -> kasalxona -> shifokor -> bemor', async () => {
  assert.equal((await call('/owner/hospitals')).status, 401);
  const h = await makeHospital('1-shahar kasalxonasi', 'admin1');
  assert.equal(h.hospital.plan, 'trial');
  assert.equal(h.hospital.maxDoctors, 3);
  assert.equal(h.hospital.maxPatients, 30);
  assert.ok(h.hospital.daysLeft >= 29);

  // kasalxona admini egasi yo'llariga kira olmaydi
  assert.equal((await call('/owner/hospitals', { token: h.adminToken })).status, 403);

  const docToken = await makeDoctor(h.adminToken, '+998901110001');
  assert.equal((await call('/admin/doctors', { token: docToken })).status, 403);

  const p = await call('/doctor/patients', { method: 'POST', token: docToken, body: { name: 'Bemor Ali', diseaseLevel: 'orta', medicine: 'Paracetamol 500mg', time: '08:30', diet: '1-stol' } });
  assert.equal(p.status, 201);
  const pt = (await login(p.data.credentials.login, p.data.credentials.password)).data.token;
  const me = await call('/patient/me', { token: pt });
  assert.equal(me.data.plan.medicine, 'Paracetamol 500mg');
  await call('/patient/taken', { method: 'POST', token: pt, body: { taken: true } });
  assert.equal((await call('/doctor/patients', { token: docToken })).data.patients[0].taken, true);
  assert.equal((await call('/patient/review', { method: 'POST', token: pt, body: { rating: 5 } })).status, 201);

  const info = await call('/admin/hospital', { token: h.adminToken });
  assert.deepEqual(info.data.hospital.usage, { doctors: 1, patients: 1 });
  const meAdmin = await call('/auth/me', { token: h.adminToken });
  assert.equal(meAdmin.data.user.hospital.name, '1-shahar kasalxonasi');
});

test('kasalxonalar bir-birining ma\'lumotini ko\'rmaydi', async () => {
  const a = await makeHospital('A kasalxona', 'adminA');
  const b = await makeHospital('B kasalxona', 'adminB');
  const docA = await makeDoctor(a.adminToken, '+998902220001');
  await makeDoctor(b.adminToken, '+998902220002');

  const listA = await call('/admin/doctors', { token: a.adminToken });
  const listB = await call('/admin/doctors', { token: b.adminToken });
  assert.equal(listA.data.doctors.length, 1);
  assert.equal(listB.data.doctors.length, 1);
  assert.notEqual(listA.data.doctors[0].id, listB.data.doctors[0].id);

  // B admini A shifokorini o'chira/yangilay olmaydi
  const idA = listA.data.doctors[0].id;
  assert.equal((await call(`/admin/doctors/${idA}`, { method: 'DELETE', token: b.adminToken })).status, 404);
  assert.equal((await call(`/admin/doctors/${idA}/reset-password`, { method: 'POST', token: b.adminToken })).status, 404);
  assert.equal((await call('/doctor/patients', { token: docA })).status, 200);
});

test('sinov limitlari, muddat va to\'xtatish', async () => {
  const h = await makeHospital('Limit kasalxona', 'adminL', { maxDoctors: 1, maxPatients: 1 });
  const doc = await makeDoctor(h.adminToken, '+998903330001');
  const second = await call('/admin/doctors', { method: 'POST', token: h.adminToken, body: { name: 'Dr2', specialty: 'X', phone: '+998903330002' } });
  assert.equal(second.status, 402);

  const mk = (n) => call('/doctor/patients', { method: 'POST', token: doc, body: { name: n, diseaseLevel: 'yengil', medicine: 'M', time: '09:00' } });
  assert.equal((await mk('B1')).status, 201);
  assert.equal((await mk('B2')).status, 402);

  // Pro'ga o'tkazish limitni cheksiz qiladi
  const up = await call(`/owner/hospitals/${h.id}`, { method: 'PATCH', token: ownerToken, body: { plan: 'pro' } });
  assert.equal(up.data.hospital.maxPatients, null);
  assert.equal((await mk('B2')).status, 201);

  // Muddat tugasa yangi qo'shib bo'lmaydi, lekin kirish ishlaydi
  await call(`/owner/hospitals/${h.id}`, { method: 'PATCH', token: ownerToken, body: { validUntil: '2020-01-01' } });
  assert.equal((await mk('B3')).status, 402);
  assert.equal((await call('/doctor/patients', { token: doc })).status, 200);
  const ext = await call(`/owner/hospitals/${h.id}`, { method: 'PATCH', token: ownerToken, body: { extendDays: 30 } });
  assert.equal(ext.data.hospital.expired, false);
  assert.equal((await mk('B3')).status, 201);

  // To'xtatilsa hamma kirish bloklanadi
  await call(`/owner/hospitals/${h.id}`, { method: 'PATCH', token: ownerToken, body: { active: false } });
  assert.equal((await call('/doctor/patients', { token: doc })).status, 403);
  assert.equal((await call('/admin/hospital', { token: h.adminToken })).status, 403);

  // Parolni yangilash va o'chirish
  const rp = await call(`/owner/hospitals/${h.id}/reset-password`, { method: 'POST', token: ownerToken });
  assert.equal(rp.status, 200);
  assert.equal((await call(`/owner/hospitals/${h.id}`, { method: 'DELETE', token: ownerToken })).status, 200);
  assert.equal(db.prepare("SELECT COUNT(*) c FROM users WHERE hospital_id = ?").get(h.id).c, 0);
});

test('eski bazani ko\'chirish (migratsiya)', () => {
  const file = path.join(os.tmpdir(), `old-${Date.now()}.db`);
  const old = new Database(file);
  old.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, role TEXT NOT NULL CHECK (role IN ('admin','doctor','patient')), login TEXT NOT NULL UNIQUE, name TEXT NOT NULL, phone TEXT, specialty TEXT, password_hash TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE TABLE patients (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, doctor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, disease_level TEXT NOT NULL, medicine TEXT NOT NULL, time TEXT NOT NULL, diet TEXT NOT NULL DEFAULT '', taken_on TEXT);
    CREATE TABLE reviews (id INTEGER PRIMARY KEY AUTOINCREMENT, patient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, doctor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, rating INTEGER NOT NULL, comment TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')));
    INSERT INTO users (role, login, name, password_hash) VALUES ('admin','admin','A','h'),('doctor','998901','D','h'),('patient','PAT-1','P','h');
    INSERT INTO patients (user_id, doctor_id, disease_level, medicine, time) VALUES (3, 2, 'orta', 'M', '08:00');
  `);
  old.close();
  const m = openDb(file);
  assert.equal(m.prepare("SELECT role FROM users WHERE login='admin'").get().role, 'owner');
  const hid = m.prepare("SELECT hospital_id h FROM users WHERE login='998901'").get().h;
  assert.ok(hid);
  assert.equal(m.prepare("SELECT hospital_id h FROM users WHERE login='PAT-1'").get().h, hid);
  assert.equal(m.prepare('SELECT COUNT(*) c FROM patients').get().c, 1);
  assert.equal(m.pragma('foreign_key_check').length, 0);
  // qayta ochilganda hech narsa buzilmaydi
  m.close();
  assert.equal(openDb(file).prepare('SELECT COUNT(*) c FROM users').get().c, 3);
  fs.unlinkSync(file);
});
