import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { authRequired } from '../auth.js';
import { config } from '../config.js';
import { addDaysStr, todayStr, newPassword } from '../db.js';
import { publicHospital } from '../plan.js';

const LOGIN_RE = /^[A-Za-z0-9._@+-]{3,40}$/;

// undefined -> default, null/'' -> cheksiz, son -> shu son
function parseLimit(v, def) {
  if (v === undefined) return { ok: true, value: def };
  if (v === null || v === '') return { ok: true, value: null };
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 100000) return { ok: false };
  return { ok: true, value: n };
}

export default function ownerRoutes(db) {
  const r = Router();
  r.use(authRequired(db, 'owner'));

  const listHospitals = () => db.prepare('SELECT * FROM hospitals ORDER BY id DESC').all().map((h) => ({
    ...publicHospital(db, h),
    createdAt: h.created_at,
    adminLogin: db.prepare("SELECT login FROM users WHERE hospital_id = ? AND role = 'admin' ORDER BY id LIMIT 1").get(h.id)?.login || null,
  }));

  r.get('/hospitals', (_req, res) => res.json({ hospitals: listHospitals() }));

  r.get('/stats', (_req, res) => {
    const rows = db.prepare('SELECT * FROM hospitals').all();
    res.json({
      hospitals: rows.length,
      trial: rows.filter((h) => h.plan === 'trial').length,
      pro: rows.filter((h) => h.plan === 'pro').length,
      doctors: db.prepare("SELECT COUNT(*) c FROM users WHERE role='doctor'").get().c,
      patients: db.prepare("SELECT COUNT(*) c FROM users WHERE role='patient'").get().c,
    });
  });

  r.post('/hospitals', (req, res) => {
    const b = req.body || {};
    const name = String(b.name || '').trim();
    const adminLogin = String(b.adminLogin || '').trim();
    const plan = b.plan === 'pro' ? 'pro' : 'trial';
    if (name.length < 2 || name.length > 120) return res.status(400).json({ error: 'Kasalxona nomini kiriting (2-120 belgi)' });
    if (!LOGIN_RE.test(adminLogin)) return res.status(400).json({ error: 'Admin logini 3-40 belgi: harf, raqam, . _ @ + -' });
    if (db.prepare('SELECT 1 FROM users WHERE lower(login)=lower(?)').get(adminLogin)) return res.status(409).json({ error: 'Bu login band' });

    const md = parseLimit(b.maxDoctors, plan === 'trial' ? config.trialMaxDoctors : null);
    const mp = parseLimit(b.maxPatients, plan === 'trial' ? config.trialMaxPatients : null);
    if (!md.ok || !mp.ok) return res.status(400).json({ error: 'Limit to\'g\'ri son bo\'lishi kerak' });
    let days = b.days === undefined ? (plan === 'trial' ? config.trialDays : null) : b.days;
    if (days !== null && (!Number.isInteger(Number(days)) || Number(days) < 0)) return res.status(400).json({ error: 'Kunlar soni noto\'g\'ri' });
    const validUntil = days === null ? null : addDaysStr(Number(days));

    const password = newPassword();
    const create = db.transaction(() => {
      const h = db.prepare('INSERT INTO hospitals (name, plan, valid_until, max_doctors, max_patients) VALUES (?,?,?,?,?)')
        .run(name, plan, validUntil, md.value, mp.value);
      db.prepare('INSERT INTO users (role, hospital_id, login, name, password_hash) VALUES (?,?,?,?,?)')
        .run('admin', h.lastInsertRowid, adminLogin, `${name} admini`, bcrypt.hashSync(password, 12));
      return h.lastInsertRowid;
    });
    const id = create();
    const h = db.prepare('SELECT * FROM hospitals WHERE id = ?').get(id);
    res.status(201).json({ hospital: publicHospital(db, h), credentials: { login: adminLogin, password } });
  });

  r.patch('/hospitals/:id', (req, res) => {
    const h = db.prepare('SELECT * FROM hospitals WHERE id = ?').get(req.params.id);
    if (!h) return res.status(404).json({ error: 'Kasalxona topilmadi' });
    const b = req.body || {};
    const next = { ...h };

    if (b.name !== undefined) {
      const n = String(b.name).trim();
      if (n.length < 2 || n.length > 120) return res.status(400).json({ error: 'Nom noto\'g\'ri' });
      next.name = n;
    }
    if (b.active !== undefined) next.active = b.active ? 1 : 0;
    if (b.plan !== undefined) {
      if (!['trial', 'pro'].includes(b.plan)) return res.status(400).json({ error: 'Tarif noto\'g\'ri' });
      next.plan = b.plan;
      // Pro'ga o'tganda, limit alohida berilmasa, cheksiz bo'ladi
      if (b.plan === 'pro' && h.plan !== 'pro') {
        if (b.maxDoctors === undefined) next.max_doctors = null;
        if (b.maxPatients === undefined) next.max_patients = null;
      }
    }
    const md = parseLimit(b.maxDoctors, next.max_doctors);
    const mp = parseLimit(b.maxPatients, next.max_patients);
    if (!md.ok || !mp.ok) return res.status(400).json({ error: 'Limit noto\'g\'ri' });
    next.max_doctors = md.value; next.max_patients = mp.value;

    if (b.extendDays !== undefined) {
      const n = Number(b.extendDays);
      if (!Number.isInteger(n) || n < 1 || n > 3650) return res.status(400).json({ error: 'Kunlar soni noto\'g\'ri' });
      const base = next.valid_until && next.valid_until > todayStr() ? next.valid_until : todayStr();
      next.valid_until = addDaysStr(n, base);
    }
    if (b.validUntil !== undefined) {
      if (b.validUntil !== null && !/^\d{4}-\d{2}-\d{2}$/.test(b.validUntil)) return res.status(400).json({ error: 'Sana YYYY-MM-DD ko\'rinishida bo\'lsin' });
      next.valid_until = b.validUntil;
    }

    db.prepare('UPDATE hospitals SET name=?, plan=?, valid_until=?, max_doctors=?, max_patients=?, active=? WHERE id=?')
      .run(next.name, next.plan, next.valid_until, next.max_doctors, next.max_patients, next.active, h.id);
    res.json({ hospital: publicHospital(db, db.prepare('SELECT * FROM hospitals WHERE id = ?').get(h.id)) });
  });

  r.post('/hospitals/:id/reset-password', (req, res) => {
    const admin = db.prepare("SELECT id, login FROM users WHERE hospital_id = ? AND role = 'admin' ORDER BY id LIMIT 1").get(req.params.id);
    if (!admin) return res.status(404).json({ error: 'Kasalxona admini topilmadi' });
    const password = newPassword();
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(password, 12), admin.id);
    res.json({ credentials: { login: admin.login, password } });
  });

  r.delete('/hospitals/:id', (req, res) => {
    const info = db.prepare('DELETE FROM hospitals WHERE id = ?').run(req.params.id);
    if (!info.changes) return res.status(404).json({ error: 'Kasalxona topilmadi' });
    res.json({ ok: true });
  });

  return r;
}
