import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { authRequired } from '../auth.js';
import { randomDigits, todayStr } from '../db.js';
import { limitError } from '../plan.js';

const LEVELS = ['yengil', 'orta', 'ogir'];
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const mapPatient = (p) => ({
  id: p.id, name: p.name, loginId: p.login, diseaseLevel: p.disease_level,
  medicine: p.medicine, time: p.time, diet: p.diet, taken: p.taken_on === todayStr(),
});

export default function doctorRoutes(db) {
  const r = Router();
  r.use(authRequired(db, 'doctor'));

  r.get('/patients', (req, res) => {
    const rows = db.prepare(`
      SELECT u.id, u.name, u.login, p.disease_level, p.medicine, p.time, p.diet, p.taken_on
      FROM patients p JOIN users u ON u.id = p.user_id
      WHERE p.doctor_id = ? ORDER BY u.id DESC`).all(req.user.id);
    res.json({ patients: rows.map(mapPatient) });
  });

  r.post('/patients', (req, res) => {
    const b = req.body || {};
    const name = String(b.name || '').trim();
    const medicine = String(b.medicine || '').trim();
    const time = String(b.time || '');
    const diet = String(b.diet || '').trim();
    const level = b.diseaseLevel;
    if (!name || !medicine || !TIME_RE.test(time) || !LEVELS.includes(level)) return res.status(400).json({ error: 'Maydonlarni to\'g\'ri to\'ldiring' });
    if (name.length > 120 || medicine.length > 200 || diet.length > 200) return res.status(400).json({ error: 'Matn juda uzun' });

    const blocked = limitError(db, req.hospital, 'patients');
    if (blocked) return res.status(402).json({ error: blocked });

    let loginId;
    do { loginId = `PAT-${randomDigits(4)}`; } while (db.prepare('SELECT 1 FROM users WHERE login = ?').get(loginId));
    const password = randomDigits(6);

    const create = db.transaction(() => {
      const u = db.prepare('INSERT INTO users (role, hospital_id, login, name, password_hash) VALUES (?,?,?,?,?)')
        .run('patient', req.hospital.id, loginId, name, bcrypt.hashSync(password, 12));
      db.prepare('INSERT INTO patients (user_id, doctor_id, disease_level, medicine, time, diet) VALUES (?,?,?,?,?,?)')
        .run(u.lastInsertRowid, req.user.id, level, medicine, time, diet);
      return u.lastInsertRowid;
    });
    const id = create();
    res.status(201).json({
      patient: mapPatient({ id, name, login: loginId, disease_level: level, medicine, time, diet, taken_on: null }),
      credentials: { login: loginId, password },
    });
  });

  r.delete('/patients/:id', (req, res) => {
    const own = db.prepare('SELECT 1 FROM patients WHERE user_id = ? AND doctor_id = ?').get(req.params.id, req.user.id);
    if (!own) return res.status(404).json({ error: 'Bemor topilmadi' });
    db.prepare("DELETE FROM users WHERE id = ? AND role = 'patient'").run(req.params.id);
    res.json({ ok: true });
  });

  r.get('/reviews', (req, res) => {
    const rows = db.prepare('SELECT rating, comment, created_at FROM reviews WHERE doctor_id = ? ORDER BY id DESC LIMIT 50').all(req.user.id);
    res.json({ reviews: rows });
  });

  return r;
}
