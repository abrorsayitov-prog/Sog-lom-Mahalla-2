import { Router } from 'express';
import { authRequired } from '../auth.js';
import { todayStr } from '../db.js';

export default function patientRoutes(db) {
  const r = Router();
  r.use(authRequired(db, 'patient'));

  const load = (userId) => db.prepare(`
    SELECT p.disease_level, p.medicine, p.time, p.diet, p.taken_on,
           d.name AS doctor_name, d.phone AS doctor_phone, d.specialty AS doctor_specialty
    FROM patients p JOIN users d ON d.id = p.doctor_id WHERE p.user_id = ?`).get(userId);

  const shape = (row) => ({
    plan: { diseaseLevel: row.disease_level, medicine: row.medicine, time: row.time, diet: row.diet, taken: row.taken_on === todayStr() },
    doctor: { name: row.doctor_name, phone: row.doctor_phone, specialty: row.doctor_specialty },
  });

  r.get('/me', (req, res) => {
    const row = load(req.user.id);
    if (!row) return res.status(404).json({ error: 'Ma\'lumot topilmadi' });
    res.json(shape(row));
  });

  r.post('/taken', (req, res) => {
    const taken = req.body?.taken !== false;
    db.prepare('UPDATE patients SET taken_on = ? WHERE user_id = ?').run(taken ? todayStr() : null, req.user.id);
    res.json(shape(load(req.user.id)));
  });

  r.post('/review', (req, res) => {
    const rating = Number(req.body?.rating);
    const comment = String(req.body?.comment || '').trim().slice(0, 1000);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return res.status(400).json({ error: 'Baho 1 dan 5 gacha bo\'lishi kerak' });
    const p = db.prepare('SELECT doctor_id FROM patients WHERE user_id = ?').get(req.user.id);
    if (!p) return res.status(404).json({ error: 'Shifokor topilmadi' });
    db.prepare('INSERT INTO reviews (patient_id, doctor_id, rating, comment) VALUES (?,?,?,?)').run(req.user.id, p.doctor_id, rating, comment);
    res.status(201).json({ ok: true });
  });

  return r;
}
