import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { authRequired } from '../auth.js';
import { newPassword } from '../db.js';
import { limitError, publicHospital } from '../plan.js';

const PHONE_RE = /^\+?[0-9 ()-]{9,20}$/;
const normPhone = (p) => String(p).replace(/[^\d+]/g, '');

// Kasalxona admini: faqat o'z kasalxonasining shifokorlarini boshqaradi
export default function adminRoutes(db) {
  const r = Router();
  r.use(authRequired(db, 'admin'));

  r.get('/hospital', (req, res) => res.json({ hospital: publicHospital(db, req.hospital) }));

  r.get('/doctors', (req, res) => {
    const rows = db.prepare(`
      SELECT u.id, u.name, u.specialty, u.phone, u.created_at,
        (SELECT COUNT(*) FROM patients p WHERE p.doctor_id = u.id) AS patient_count,
        (SELECT ROUND(AVG(rating), 1) FROM reviews v WHERE v.doctor_id = u.id) AS avg_rating
      FROM users u WHERE u.role = 'doctor' AND u.hospital_id = ? ORDER BY u.id DESC`).all(req.hospital.id);
    res.json({ doctors: rows });
  });

  r.post('/doctors', (req, res) => {
    const name = String(req.body?.name || '').trim();
    const specialty = String(req.body?.specialty || '').trim();
    const phone = String(req.body?.phone || '').trim();
    if (!name || !specialty || !PHONE_RE.test(phone)) return res.status(400).json({ error: 'F.I.Sh, mutaxassislik va to\'g\'ri telefon raqam kerak' });
    const blocked = limitError(db, req.hospital, 'doctors');
    if (blocked) return res.status(402).json({ error: blocked });
    const login = normPhone(phone);
    if (db.prepare('SELECT 1 FROM users WHERE lower(login)=lower(?)').get(login)) return res.status(409).json({ error: 'Bu telefon raqam bilan shifokor allaqachon bor' });
    const password = newPassword();
    const info = db.prepare('INSERT INTO users (role, hospital_id, login, name, phone, specialty, password_hash) VALUES (?,?,?,?,?,?,?)')
      .run('doctor', req.hospital.id, login, name, phone, specialty, bcrypt.hashSync(password, 12));
    res.status(201).json({ doctor: { id: info.lastInsertRowid, name, specialty, phone }, credentials: { login, password } });
  });

  r.post('/doctors/:id/reset-password', (req, res) => {
    const d = db.prepare("SELECT id, login FROM users WHERE id = ? AND role = 'doctor' AND hospital_id = ?").get(req.params.id, req.hospital.id);
    if (!d) return res.status(404).json({ error: 'Shifokor topilmadi' });
    const password = newPassword();
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(password, 12), d.id);
    res.json({ credentials: { login: d.login, password } });
  });

  r.delete('/doctors/:id', (req, res) => {
    const d = db.prepare("SELECT id FROM users WHERE id = ? AND role = 'doctor' AND hospital_id = ?").get(req.params.id, req.hospital.id);
    if (!d) return res.status(404).json({ error: 'Shifokor topilmadi' });
    const del = db.transaction(() => {
      // Shifokorning bemor foydalanuvchilarini ham o'chiramiz
      db.prepare("DELETE FROM users WHERE role='patient' AND id IN (SELECT user_id FROM patients WHERE doctor_id = ?)").run(d.id);
      db.prepare('DELETE FROM users WHERE id = ?').run(d.id);
    });
    del();
    res.json({ ok: true });
  });

  return r;
}
