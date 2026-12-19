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
