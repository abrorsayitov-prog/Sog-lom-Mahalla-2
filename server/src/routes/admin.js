import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { authRequired } from '../auth.js';

const PHONE_RE = /^\+?[0-9 ()-]{9,20}$/;
const normPhone = (p) => String(p).replace(/[^\d+]/g, '');

export default function adminRoutes(db) {
  const r = Router();
  r.use(authRequired(db, 'admin'));

  r.get('/stats', (_req, res) => {
    const count = (role) => db.prepare('SELECT COUNT(*) c FROM users WHERE role = ?').get(role).c;
    res.json({ doctors: count('doctor'), patients: count('patient') });
  });

  r.get('/doctors', (_req, res) => {
    const rows = db.prepare(`
      SELECT u.id, u.name, u.specialty, u.phone, u.created_at,
        (SELECT COUNT(*) FROM patients p WHERE p.doctor_id = u.id) AS patient_count,
        (SELECT ROUND(AVG(rating), 1) FROM reviews v WHERE v.doctor_id = u.id) AS avg_rating
      FROM users u WHERE u.role = 'doctor' ORDER BY u.id DESC`).all();
    res.json({ doctors: rows });
  });

  // Shifokor yaratish: login = telefon raqam, parol tasodifiy va faqat shu javobda qaytariladi
  r.post('/doctors', (req, res) => {
    const name = String(req.body?.name || '').trim();
    const specialty = String(req.body?.specialty || '').trim();
    const phone = String(req.body?.phone || '').trim();
    if (!name || !specialty || !PHONE_RE.test(phone)) return res.status(400).json({ error: 'F.I.Sh, mutaxassislik va to\'g\'ri telefon raqam kerak' });
    const login = normPhone(phone);
    if (db.prepare('SELECT 1 FROM users WHERE lower(login)=lower(?)').get(login)) return res.status(409).json({ error: 'Bu telefon raqam bilan shifokor allaqachon bor' });
    const password = crypto.randomBytes(6).toString('base64url');
    const info = db.prepare('INSERT INTO users (role, login, name, phone, specialty, password_hash) VALUES (?,?,?,?,?,?)')
      .run('doctor', login, name, phone, specialty, bcrypt.hashSync(password, 12));
    res.status(201).json({ doctor: { id: info.lastInsertRowid, name, specialty, phone }, credentials: { login, password } });
  });

  r.delete('/doctors/:id', (req, res) => {
    const info = db.prepare("DELETE FROM users WHERE id = ? AND role = 'doctor'").run(req.params.id);
    if (!info.changes) return res.status(404).json({ error: 'Shifokor topilmadi' });
    // Shifokorning bemorlari ON DELETE CASCADE orqali patients jadvalidan o'chadi; user qatorlarini ham tozalaymiz
    db.prepare("DELETE FROM users WHERE role='patient' AND id NOT IN (SELECT user_id FROM patients)").run();
    res.json({ ok: true });
  });

  return r;
}
