import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { signToken, authRequired } from '../auth.js';
import { publicHospital } from '../plan.js';

const DUMMY_HASH = bcrypt.hashSync('dummy-password', 12);

export default function authRoutes(db) {
  const r = Router();
  const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false,
    message: { error: 'Juda ko\'p urinish. 15 daqiqadan keyin qayta urinib ko\'ring' } });

  const withHospital = (user, hospital) => ({ ...user, hospital: hospital ? publicHospital(db, hospital) : null });

  r.post('/login', limiter, (req, res) => {
    const login = String(req.body?.login || '').trim();
    const password = String(req.body?.password || '');
    const role = req.body?.role;
    if (!login || !password) return res.status(400).json({ error: 'Login va parolni kiriting' });
    const user = db.prepare('SELECT * FROM users WHERE lower(login) = lower(?)').get(login);
    const ok = bcrypt.compareSync(password, user ? user.password_hash : DUMMY_HASH);
    if (!user || !ok || (role && user.role !== role)) return res.status(401).json({ error: 'Login yoki parol xato' });
    const hospital = user.hospital_id ? db.prepare('SELECT * FROM hospitals WHERE id = ?').get(user.hospital_id) : null;
    if (hospital && !hospital.active) return res.status(403).json({ error: 'Kasalxona hisobi to\'xtatilgan. Administrator bilan bog\'laning' });
    const { password_hash, ...safe } = user;
    res.json({ token: signToken(user), user: withHospital(safe, hospital) });
  });

  r.get('/me', authRequired(db), (req, res) => res.json({ user: withHospital(req.user, req.hospital) }));
  return r;
}
