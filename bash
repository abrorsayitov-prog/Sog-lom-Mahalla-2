
set -e
mkdir -p server/src/routes
cat > server/src/routes/auth.js <<'EOF_0'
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
EOF_0
mkdir -p server/src/routes
cat > server/src/routes/owner.js <<'EOF_1'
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
EOF_1
mkdir -p server/src/routes
cat > server/src/routes/admin.js <<'EOF_2'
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
EOF_2
mkdir -p server/src/routes
cat > server/src/routes/doctor.js <<'EOF_3'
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
EOF_3
mkdir -p server
cat > server/.env.example <<'EOF_4'
PORT=5000
# Kamida 32 belgilik tasodifiy qator: node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
JWT_SECRET=
# Platforma egasi (siz). Birinchi ishga tushirishda yaratiladi. Parol bo'sh bo'lsa, tasodifiy yaratilib konsolda bir marta ko'rsatiladi.
OWNER_LOGIN=owner
OWNER_PASSWORD=
# Yangi kasalxona uchun sinov (tekin) tarifi
TRIAL_DAYS=30
TRIAL_MAX_DOCTORS=3
TRIAL_MAX_PATIENTS=30
# Frontend manzili (CORS). Vergul bilan bir nechta berish mumkin.
CORS_ORIGIN=http://localhost:5173
DB_PATH=./data/mahalla.db
EOF_4
echo "u2 tayyor"

set -e
mkdir -p src
cat > src/api.js <<'EOF_0'
// Backend bilan ishlash uchun yagona joy. Production'da VITE_API_URL (masalan https://api.example.uz) beriladi.
const BASE = (import.meta.env.VITE_API_URL || '') + '/api';
const KEY = 'sm_token';

export const tokenStore = {
  get: () => localStorage.getItem(KEY),
  set: (t) => localStorage.setItem(KEY, t),
  clear: () => localStorage.removeItem(KEY),
};

async function request(path, { method = 'GET', body } = {}) {
  const token = tokenStore.get();
  let res;
  try {
    res = await fetch(BASE + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Serverga ulanib bo\'lmadi. Backend ishlayotganini tekshiring.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Xatolik yuz berdi');
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  get: (p) => request(p),
  post: (p, body) => request(p, { method: 'POST', body }),
  patch: (p, body) => request(p, { method: 'PATCH', body }),
  del: (p) => request(p, { method: 'DELETE' }),
};
EOF_0
mkdir -p src
cat > src/App.jsx <<'EOF_1'
import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import OwnerPanel from './pages/OwnerPanel';
import AdminPanel from './pages/AdminPanel';
import DoctorPanel from './pages/DoctorPanel';
import PatientPanel from './pages/PatientPanel';
import Presentation from './pages/Presentation';

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Presentation />} />
        <Route path="/owner/*" element={<OwnerPanel />} />
        <Route path="/admin/*" element={<AdminPanel />} />
        <Route path="/doctor/*" element={<DoctorPanel />} />
        <Route path="/patient/*" element={<PatientPanel />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
EOF_1
mkdir -p src/pages
cat > src/pages/OwnerPanel.jsx <<'EOF_2'
import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Building2, LogOut, Plus, Trash2, KeyRound, Clock, Power, Crown } from 'lucide-react';
import LoginCard from '../components/LoginCard';
import { useAuth } from '../context/AuthContext';
import { api } from '../api';

const fmtLimit = (used, max) => (max == null ? `${used}` : `${used}/${max}`);

export default function OwnerPanel() {
  const { user, loading, logout } = useAuth();
  const isOwner = user?.role === 'owner';
  const [hospitals, setHospitals] = useState([]);
  const [stats, setStats] = useState(null);
  const [form, setForm] = useState({ name: '', adminLogin: '' });
  const [created, setCreated] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    api.get('/owner/hospitals').then((d) => setHospitals(d.hospitals)).catch((e) => setError(e.message));
    api.get('/owner/stats').then(setStats).catch(() => {});
  }, []);

  useEffect(() => { if (isOwner) load(); }, [isOwner, load]);

  const run = async (fn) => {
    setError('');
    try { await fn(); load(); } catch (e) { setError(e.message); }
  };

  const addHospital = (e) => {
    e.preventDefault();
    run(async () => {
      const res = await api.post('/owner/hospitals', { ...form, plan: 'trial' });
      setCreated({ title: res.hospital.name, ...res.credentials });
      setForm({ name: '', adminLogin: '' });
    });
  };
  const patch = (id, body) => run(() => api.patch(`/owner/hospitals/${id}`, body));
  const resetPassword = (h) => run(async () => {
    const res = await api.post(`/owner/hospitals/${h.id}/reset-password`, {});
    setCreated({ title: h.name, ...res.credentials });
  });
  const remove = (h) => {
    if (!window.confirm(`"${h.name}" va uning barcha shifokor va bemorlari butunlay o'chiriladi. Davom etasizmi?`)) return;
    run(() => api.del(`/owner/hospitals/${h.id}`));
  };

  if (loading) return <div className="min-h-screen bg-slate-950" />;
  if (!isOwner) {
    return (
      <LoginCard
        role="owner"
        title="Platforma Egasi"
        subtitle="Kasalxonalarni boshqarish uchun kiring"
        loginPlaceholder="Login"
        theme={{
          border: 'border-amber-500/30', title: 'text-amber-300', icon: 'text-amber-400',
          focus: 'focus:border-amber-400', button: 'bg-amber-500 hover:bg-amber-400',
        }}
        footer={<Link to="/" className="text-slate-400 hover:text-white text-sm">Bosh sahifa</Link>}
      />
    );
  }

  const btn = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold border transition-all';

  return (
    <div className="min-h-screen bg-slate-950 text-white font-sans">
      <header className="flex justify-between items-center p-6 bg-slate-900/60 border-b border-white/10">
        <h1 className="text-2xl font-black text-amber-300 flex items-center gap-3"><Building2 className="w-7 h-7" /> Sog'lom Mahalla: Kasalxonalar</h1>
        <button onClick={logout} className="flex items-center gap-2 px-4 py-2 bg-red-500/10 text-red-400 border border-red-500/30 rounded-xl hover:bg-red-500/20"><LogOut className="w-5 h-5" /> Chiqish</button>
      </header>

      <main className="max-w-6xl mx-auto p-6 space-y-6">
        {error && <div className="bg-red-500/20 text-red-400 p-3 rounded-xl text-sm border border-red-500/30">{error}</div>}
        {created && (
          <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 p-4 rounded-2xl text-sm">
            <p className="font-bold mb-1">{created.title}: kirish ma'lumotlarini kasalxona administratoriga bering (parol qayta ko'rsatilmaydi):</p>
            <p className="font-mono">Login: {created.login} &nbsp; Parol: {created.password}</p>
            <p className="text-xs mt-1 text-emerald-300/80">Kirish manzili: /admin</p>
            <button onClick={() => setCreated(null)} className="mt-2 text-xs underline">Yopish</button>
          </div>
        )}

        {stats && (
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {[['Kasalxonalar', stats.hospitals], ['Sinovda', stats.trial], ['Pro', stats.pro], ['Shifokorlar', stats.doctors], ['Bemorlar', stats.patients]].map(([label, v]) => (
              <div key={label} className="bg-slate-900/60 border border-white/10 rounded-2xl p-4">
                <p className="text-2xl font-black text-amber-300">{v}</p>
                <p className="text-xs text-slate-400">{label}</p>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={addHospital} className="bg-slate-900/60 border border-amber-500/20 rounded-3xl p-6">
          <h2 className="text-lg font-bold text-amber-300 flex items-center gap-2 mb-4"><Plus className="w-5 h-5" /> Yangi kasalxona (sinov tarifi bilan)</h2>
          <div className="grid md:grid-cols-3 gap-3">
            <input required placeholder="Kasalxona nomi" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="bg-slate-950/60 border border-slate-700 rounded-xl p-3 text-sm outline-none focus:border-amber-400" />
            <input required placeholder="Admin logini (masalan: shahar1)" value={form.adminLogin} onChange={(e) => setForm({ ...form, adminLogin: e.target.value })} className="bg-slate-950/60 border border-slate-700 rounded-xl p-3 text-sm outline-none focus:border-amber-400" />
            <button type="submit" className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl p-3">Qo'shish</button>
          </div>
        </form>

        <div className="space-y-3">
          {hospitals.length === 0 && <p className="text-slate-500 text-center py-8">Hozircha kasalxonalar yo'q.</p>}
          {hospitals.map((h) => (
            <div key={h.id} className={`bg-slate-900/60 border rounded-2xl p-5 ${h.active ? 'border-white/10' : 'border-red-500/30 opacity-80'}`}>
              <div className="flex flex-wrap justify-between gap-3">
                <div>
                  <h3 className="font-bold text-lg flex items-center gap-2">
                    {h.name}
                    <span className={`text-xs px-2 py-0.5 rounded-full border ${h.plan === 'pro' ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30'}`}>{h.plan === 'pro' ? 'Pro' : 'Sinov'}</span>
                    {!h.active && <span className="text-xs px-2 py-0.5 rounded-full bg-red-500/20 text-red-300 border border-red-500/40">To'xtatilgan</span>}
                    {h.expired && <span className="text-xs px-2 py-0.5 rounded-full bg-red-500/20 text-red-300 border border-red-500/40">Muddati tugagan</span>}
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Admin: {h.adminLogin} · Shifokorlar: {fmtLimit(h.usage.doctors, h.maxDoctors)} · Bemorlar: {fmtLimit(h.usage.patients, h.maxPatients)} · {h.validUntil ? `${h.validUntil} gacha (${h.daysLeft} kun)` : 'Muddatsiz'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 items-start">
                  <button onClick={() => patch(h.id, { extendDays: 30 })} className={`${btn} border-cyan-500/30 text-cyan-300 hover:bg-cyan-500/10`}><Clock className="w-3.5 h-3.5" /> +30 kun</button>
                  {h.plan !== 'pro' && <button onClick={() => patch(h.id, { plan: 'pro', extendDays: 365 })} className={`${btn} border-amber-500/40 text-amber-300 hover:bg-amber-500/10`}><Crown className="w-3.5 h-3.5" /> Pro'ga (1 yil)</button>}
                  <button onClick={() => patch(h.id, { active: !h.active })} className={`${btn} border-slate-600 text-slate-300 hover:bg-slate-700/40`}><Power className="w-3.5 h-3.5" /> {h.active ? "To'xtatish" : 'Yoqish'}</button>
                  <button onClick={() => resetPassword(h)} className={`${btn} border-slate-600 text-slate-300 hover:bg-slate-700/40`}><KeyRound className="w-3.5 h-3.5" /> Yangi parol</button>
                  <button onClick={() => remove(h)} className={`${btn} border-red-500/30 text-red-400 hover:bg-red-500/10`}><Trash2 className="w-3.5 h-3.5" /> O'chirish</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
EOF_2
mkdir -p src/pages
cat > src/pages/AdminPanel.jsx <<'EOF_3'
import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import AdminLogin from '../components/AdminLogin';
import { Globe, ChevronDown, UserPlus, Users, LogOut, Trash2, ShieldCheck, KeyRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { api } from '../api';

export default function AdminPanel() {
  const { t, i18n } = useTranslation();
  const [isLangOpen, setIsLangOpen] = useState(false);
  const { user, loading, logout } = useAuth();
  const [doctors, setDoctors] = useState([]);
  const [form, setForm] = useState({ name: '', specialty: '', phone: '' });
  const [created, setCreated] = useState(null); // yangi shifokor login/paroli (bir marta ko'rsatiladi)
  const [error, setError] = useState('');
  const [hospital, setHospital] = useState(null);
  const isAdmin = user?.role === 'admin';

  const loadDoctors = useCallback(() => {
    api.get('/admin/doctors').then((d) => setDoctors(d.doctors)).catch((e) => setError(e.message));
    api.get('/admin/hospital').then((d) => setHospital(d.hospital)).catch(() => {});
  }, []);

  useEffect(() => { if (isAdmin) loadDoctors(); }, [isAdmin, loadDoctors]);

  const addDoctor = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const res = await api.post('/admin/doctors', form);
      setCreated(res.credentials);
      setForm({ name: '', specialty: '', phone: '' });
      loadDoctors();
    } catch (err) { setError(err.message); }
  };

  const removeDoctor = async (id) => {
    if (!window.confirm("Shifokor va uning barcha bemorlari o'chiriladi. Davom etasizmi?")) return;
    try { await api.del(`/admin/doctors/${id}`); loadDoctors(); } catch (err) { setError(err.message); }
  };

  const resetDoctorPassword = async (id) => {
    if (!window.confirm('Shifokorga yangi parol yaratilsinmi? Eski parol ishlamay qoladi.')) return;
    try { const res = await api.post(`/admin/doctors/${id}/reset-password`, {}); setCreated(res.credentials); } catch (err) { setError(err.message); }
  };

  const changeLanguage = (lng) => {
    i18n.changeLanguage(lng);
    setIsLangOpen(false);
  };

  if (loading) return <div className="min-h-screen bg-slate-950" />;
  if (!isAdmin) return <AdminLogin />;

  return (
    <div className="min-h-screen relative overflow-hidden bg-slate-950 font-sans text-white">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-blue-900/40 via-slate-950 to-slate-950"></div>
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-cyan-500/20 rounded-full blur-[120px] animate-pulse"></div>

      <header className="relative z-50 flex justify-between items-center p-6 bg-slate-900/60 backdrop-blur-md border-b border-white/10">
        <h1 className="text-2xl font-black tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-blue-600">Sog'lom Mahalla - Admin</h1>

        <div className="flex items-center gap-4">
          <Link to="/doctor" className="text-sm font-bold text-blue-400 hover:text-white transition-all bg-blue-500/10 px-4 py-2 rounded-xl border border-blue-500/20">Doktor Panel</Link>
          <Link to="/patient" className="text-sm font-bold text-orange-400 hover:text-white transition-all bg-orange-500/10 px-4 py-2 rounded-xl border border-orange-500/20">Bemor Panel</Link>

          <div className="relative z-50">
            <button onClick={() => setIsLangOpen(!isLangOpen)} className="flex items-center gap-2 px-4 py-2 bg-slate-800/80 rounded-full border border-cyan-500/30 hover:bg-slate-700 transition-all">
              <Globe className="w-5 h-5 text-cyan-400 animate-[spin_4s_linear_infinite]" />
              <span className="uppercase text-sm font-bold text-cyan-100">{i18n.language}</span>
              <ChevronDown className={`w-4 h-4 text-cyan-100 transition-transform ${isLangOpen ? 'rotate-180' : ''}`} />
            </button>
            {isLangOpen && (
              <div className="absolute right-0 mt-2 w-44 bg-slate-800 border border-cyan-500/40 rounded-xl shadow-2xl overflow-hidden z-50">
                <button onClick={() => changeLanguage('uz')} className="w-full text-left px-4 py-3 hover:bg-cyan-500/20 text-sm border-b border-white/5">🇺🇿 O'zbekcha</button>
                <button onClick={() => changeLanguage('ru')} className="w-full text-left px-4 py-3 hover:bg-cyan-500/20 text-sm border-b border-white/5">🇷🇺 Русский</button>
                <button onClick={() => changeLanguage('en')} className="w-full text-left px-4 py-3 hover:bg-cyan-500/20 text-sm">🇬🇧 English</button>
              </div>
            )}
          </div>

          <button onClick={logout} className="flex items-center gap-2 px-4 py-2 bg-red-500/10 text-red-400 border border-red-500/30 rounded-xl hover:bg-red-500/20 transition-all">
            <LogOut className="w-5 h-5" /> Chiqish
          </button>
        </div>
      </header>

      <main className="relative z-10 p-6 max-w-7xl mx-auto mt-4">
        <div className="flex justify-between items-center mb-10">
          <div>
            <h1 className="text-4xl font-black text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 to-blue-500 drop-shadow-[0_0_15px_rgba(6,182,212,0.6)]">{t('admin_panel')}</h1>
            <p className="text-slate-400 mt-2">Vrachlarni ro'yxatga olish va tizimni boshqarish</p>
          </div>
        </div>

        {hospital && (
          <div className={`mb-6 p-4 rounded-2xl text-sm border ${hospital.expired ? 'bg-red-500/10 border-red-500/30 text-red-200' : hospital.plan === 'pro' ? 'bg-amber-500/10 border-amber-500/30 text-amber-100' : 'bg-cyan-500/10 border-cyan-500/30 text-cyan-100'}`}>
            <p className="font-bold">{hospital.name}: {hospital.plan === 'pro' ? 'Pro tarif' : 'Sinov tarifi'}{hospital.expired ? ' (muddati tugagan)' : hospital.daysLeft != null ? ` (${hospital.daysLeft} kun qoldi)` : ''}</p>
            <p className="text-xs mt-1 opacity-90">
              Shifokorlar: {hospital.maxDoctors == null ? hospital.usage.doctors : `${hospital.usage.doctors}/${hospital.maxDoctors}`} · Bemorlar: {hospital.maxPatients == null ? hospital.usage.patients : `${hospital.usage.patients}/${hospital.maxPatients}`}
              {hospital.plan !== 'pro' && " · Cheksiz imkoniyat uchun Pro tarifga o'ting: yetkazib beruvchi bilan bog'laning."}
            </p>
          </div>
        )}
        {error && <div className="bg-red-500/20 text-red-400 p-3 rounded-xl mb-6 text-sm border border-red-500/30">{error}</div>}
        {created && (
          <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 p-4 rounded-2xl mb-6 text-sm">
            <p className="font-bold mb-1">Kirish ma'lumotlarini shifokorga bering (parol qayta ko'rsatilmaydi):</p>
            <p className="font-mono">Login: {created.login} &nbsp; Parol: {created.password}</p>
            <button onClick={() => setCreated(null)} className="mt-2 text-xs underline">Yopish</button>
          </div>
        )}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="bg-slate-900/50 backdrop-blur-xl border border-cyan-500/20 p-8 rounded-3xl shadow-lg relative overflow-hidden group">
            <h2 className="text-xl font-bold flex items-center gap-3 mb-6 text-cyan-300"><UserPlus className="w-6 h-6" /> Yangi Vrach Qo'shish</h2>
            <form onSubmit={addDoctor} className="space-y-5">
              <input type="text" required placeholder="F.I.Sh (Dr. Sobir Alimov)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full bg-slate-950/50 border border-slate-700 rounded-xl p-4 text-sm focus:border-cyan-500 outline-none placeholder-slate-500 text-white" />
              <input type="text" required placeholder="Mutaxassisligi (Kardiolog)" value={form.specialty} onChange={(e) => setForm({ ...form, specialty: e.target.value })} className="w-full bg-slate-950/50 border border-slate-700 rounded-xl p-4 text-sm focus:border-cyan-500 outline-none placeholder-slate-500 text-white" />
              <input type="tel" required placeholder="Telefon raqam (+998 90 123 45 67)" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full bg-slate-950/50 border border-slate-700 rounded-xl p-4 text-sm focus:border-cyan-500 outline-none placeholder-slate-500 text-white" />
              <button type="submit" className="w-full py-4 bg-gradient-to-r from-cyan-500 to-blue-600 rounded-xl font-bold shadow-lg hover:shadow-cyan-500/50 transition-all transform hover:-translate-y-1">Ro'yxatga Olish</button>
            </form>
          </div>

          <div className="bg-slate-900/50 backdrop-blur-xl border border-cyan-500/20 p-8 rounded-3xl shadow-lg">
            <h2 className="text-xl font-bold flex items-center gap-3 mb-6 text-cyan-300"><Users className="w-6 h-6" /> Vrachlar ({doctors.length})</h2>
            <div className="space-y-3">
              {doctors.length === 0 && <p className="text-slate-500 text-center py-6">Hozircha shifokorlar yo'q.</p>}
              {doctors.map((d) => (
                <div key={d.id} className="bg-slate-950/60 border border-slate-700/50 rounded-2xl p-5 flex justify-between items-center">
                  <div className="flex items-center gap-4">
                    <div className="w-14 h-14 bg-cyan-500/10 rounded-full flex items-center justify-center text-cyan-400 border border-cyan-500/30"><ShieldCheck className="w-7 h-7" /></div>
                    <div>
                      <h3 className="font-bold text-white text-lg">{d.name}</h3>
                      <p className="text-xs text-slate-400">{d.specialty} · {d.phone}</p>
                      <p className="text-xs text-slate-500 mt-1">Bemorlar: {d.patient_count} · Reyting: {d.avg_rating ? `${d.avg_rating}/5` : "yo'q"}</p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                  <button onClick={() => resetDoctorPassword(d.id)} title="Yangi parol" className="p-3 bg-slate-500/10 text-slate-300 rounded-xl hover:bg-slate-600 hover:text-white transition-all"><KeyRound className="w-5 h-5" /></button>
                  <button onClick={() => removeDoctor(d.id)} className="p-3 bg-red-500/10 text-red-400 rounded-xl hover:bg-red-500 hover:text-white transition-all"><Trash2 className="w-5 h-5" /></button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
EOF_3
mkdir -p server/test
cat > server/test/api.test.js <<'EOF_4'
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
EOF_4
echo "u3 tayyor"

set -e
mkdir -p src
cat > src/api.js <<'EOF_0'
// Backend bilan ishlash uchun yagona joy. Production'da VITE_API_URL (masalan https://api.example.uz) beriladi.
const BASE = (import.meta.env.VITE_API_URL || '') + '/api';
const KEY = 'sm_token';

export const tokenStore = {
  get: () => localStorage.getItem(KEY),
  set: (t) => localStorage.setItem(KEY, t),
  clear: () => localStorage.removeItem(KEY),
};

async function request(path, { method = 'GET', body } = {}) {
  const token = tokenStore.get();
  let res;
  try {
    res = await fetch(BASE + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Serverga ulanib bo\'lmadi. Backend ishlayotganini tekshiring.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Xatolik yuz berdi');
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  get: (p) => request(p),
  post: (p, body) => request(p, { method: 'POST', body }),
  patch: (p, body) => request(p, { method: 'PATCH', body }),
  del: (p) => request(p, { method: 'DELETE' }),
};
EOF_0
mkdir -p src
cat > src/App.jsx <<'EOF_1'
import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import OwnerPanel from './pages/OwnerPanel';
import AdminPanel from './pages/AdminPanel';
import DoctorPanel from './pages/DoctorPanel';
import PatientPanel from './pages/PatientPanel';
import Presentation from './pages/Presentation';

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Presentation />} />
        <Route path="/owner/*" element={<OwnerPanel />} />
        <Route path="/admin/*" element={<AdminPanel />} />
        <Route path="/doctor/*" element={<DoctorPanel />} />
        <Route path="/patient/*" element={<PatientPanel />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
EOF_1
mkdir -p src/pages
cat > src/pages/OwnerPanel.jsx <<'EOF_2'
import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Building2, LogOut, Plus, Trash2, KeyRound, Clock, Power, Crown } from 'lucide-react';
import LoginCard from '../components/LoginCard';
import { useAuth } from '../context/AuthContext';
import { api } from '../api';

const fmtLimit = (used, max) => (max == null ? `${used}` : `${used}/${max}`);

export default function OwnerPanel() {
  const { user, loading, logout } = useAuth();
  const isOwner = user?.role === 'owner';
  const [hospitals, setHospitals] = useState([]);
  const [stats, setStats] = useState(null);
  const [form, setForm] = useState({ name: '', adminLogin: '' });
  const [created, setCreated] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    api.get('/owner/hospitals').then((d) => setHospitals(d.hospitals)).catch((e) => setError(e.message));
    api.get('/owner/stats').then(setStats).catch(() => {});
  }, []);

  useEffect(() => { if (isOwner) load(); }, [isOwner, load]);

  const run = async (fn) => {
    setError('');
    try { await fn(); load(); } catch (e) { setError(e.message); }
  };

  const addHospital = (e) => {
    e.preventDefault();
    run(async () => {
      const res = await api.post('/owner/hospitals', { ...form, plan: 'trial' });
      setCreated({ title: res.hospital.name, ...res.credentials });
      setForm({ name: '', adminLogin: '' });
    });
  };
  const patch = (id, body) => run(() => api.patch(`/owner/hospitals/${id}`, body));
  const resetPassword = (h) => run(async () => {
    const res = await api.post(`/owner/hospitals/${h.id}/reset-password`, {});
    setCreated({ title: h.name, ...res.credentials });
  });
  const remove = (h) => {
    if (!window.confirm(`"${h.name}" va uning barcha shifokor va bemorlari butunlay o'chiriladi. Davom etasizmi?`)) return;
    run(() => api.del(`/owner/hospitals/${h.id}`));
  };

  if (loading) return <div className="min-h-screen bg-slate-950" />;
  if (!isOwner) {
    return (
      <LoginCard
        role="owner"
        title="Platforma Egasi"
        subtitle="Kasalxonalarni boshqarish uchun kiring"
        loginPlaceholder="Login"
        theme={{
          border: 'border-amber-500/30', title: 'text-amber-300', icon: 'text-amber-400',
          focus: 'focus:border-amber-400', button: 'bg-amber-500 hover:bg-amber-400',
        }}
        footer={<Link to="/" className="text-slate-400 hover:text-white text-sm">Bosh sahifa</Link>}
      />
    );
  }

  const btn = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold border transition-all';

  return (
    <div className="min-h-screen bg-slate-950 text-white font-sans">
      <header className="flex justify-between items-center p-6 bg-slate-900/60 border-b border-white/10">
        <h1 className="text-2xl font-black text-amber-300 flex items-center gap-3"><Building2 className="w-7 h-7" /> Sog'lom Mahalla: Kasalxonalar</h1>
        <button onClick={logout} className="flex items-center gap-2 px-4 py-2 bg-red-500/10 text-red-400 border border-red-500/30 rounded-xl hover:bg-red-500/20"><LogOut className="w-5 h-5" /> Chiqish</button>
      </header>

      <main className="max-w-6xl mx-auto p-6 space-y-6">
        {error && <div className="bg-red-500/20 text-red-400 p-3 rounded-xl text-sm border border-red-500/30">{error}</div>}
        {created && (
          <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 p-4 rounded-2xl text-sm">
            <p className="font-bold mb-1">{created.title}: kirish ma'lumotlarini kasalxona administratoriga bering (parol qayta ko'rsatilmaydi):</p>
            <p className="font-mono">Login: {created.login} &nbsp; Parol: {created.password}</p>
            <p className="text-xs mt-1 text-emerald-300/80">Kirish manzili: /admin</p>
            <button onClick={() => setCreated(null)} className="mt-2 text-xs underline">Yopish</button>
          </div>
        )}

        {stats && (
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {[['Kasalxonalar', stats.hospitals], ['Sinovda', stats.trial], ['Pro', stats.pro], ['Shifokorlar', stats.doctors], ['Bemorlar', stats.patients]].map(([label, v]) => (
              <div key={label} className="bg-slate-900/60 border border-white/10 rounded-2xl p-4">
                <p className="text-2xl font-black text-amber-300">{v}</p>
                <p className="text-xs text-slate-400">{label}</p>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={addHospital} className="bg-slate-900/60 border border-amber-500/20 rounded-3xl p-6">
          <h2 className="text-lg font-bold text-amber-300 flex items-center gap-2 mb-4"><Plus className="w-5 h-5" /> Yangi kasalxona (sinov tarifi bilan)</h2>
          <div className="grid md:grid-cols-3 gap-3">
            <input required placeholder="Kasalxona nomi" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="bg-slate-950/60 border border-slate-700 rounded-xl p-3 text-sm outline-none focus:border-amber-400" />
            <input required placeholder="Admin logini (masalan: shahar1)" value={form.adminLogin} onChange={(e) => setForm({ ...form, adminLogin: e.target.value })} className="bg-slate-950/60 border border-slate-700 rounded-xl p-3 text-sm outline-none focus:border-amber-400" />
            <button type="submit" className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl p-3">Qo'shish</button>
          </div>
        </form>

        <div className="space-y-3">
          {hospitals.length === 0 && <p className="text-slate-500 text-center py-8">Hozircha kasalxonalar yo'q.</p>}
          {hospitals.map((h) => (
            <div key={h.id} className={`bg-slate-900/60 border rounded-2xl p-5 ${h.active ? 'border-white/10' : 'border-red-500/30 opacity-80'}`}>
              <div className="flex flex-wrap justify-between gap-3">
                <div>
                  <h3 className="font-bold text-lg flex items-center gap-2">
                    {h.name}
                    <span className={`text-xs px-2 py-0.5 rounded-full border ${h.plan === 'pro' ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30'}`}>{h.plan === 'pro' ? 'Pro' : 'Sinov'}</span>
                    {!h.active && <span className="text-xs px-2 py-0.5 rounded-full bg-red-500/20 text-red-300 border border-red-500/40">To'xtatilgan</span>}
                    {h.expired && <span className="text-xs px-2 py-0.5 rounded-full bg-red-500/20 text-red-300 border border-red-500/40">Muddati tugagan</span>}
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Admin: {h.adminLogin} · Shifokorlar: {fmtLimit(h.usage.doctors, h.maxDoctors)} · Bemorlar: {fmtLimit(h.usage.patients, h.maxPatients)} · {h.validUntil ? `${h.validUntil} gacha (${h.daysLeft} kun)` : 'Muddatsiz'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 items-start">
                  <button onClick={() => patch(h.id, { extendDays: 30 })} className={`${btn} border-cyan-500/30 text-cyan-300 hover:bg-cyan-500/10`}><Clock className="w-3.5 h-3.5" /> +30 kun</button>
                  {h.plan !== 'pro' && <button onClick={() => patch(h.id, { plan: 'pro', extendDays: 365 })} className={`${btn} border-amber-500/40 text-amber-300 hover:bg-amber-500/10`}><Crown className="w-3.5 h-3.5" /> Pro'ga (1 yil)</button>}
                  <button onClick={() => patch(h.id, { active: !h.active })} className={`${btn} border-slate-600 text-slate-300 hover:bg-slate-700/40`}><Power className="w-3.5 h-3.5" /> {h.active ? "To'xtatish" : 'Yoqish'}</button>
                  <button onClick={() => resetPassword(h)} className={`${btn} border-slate-600 text-slate-300 hover:bg-slate-700/40`}><KeyRound className="w-3.5 h-3.5" /> Yangi parol</button>
                  <button onClick={() => remove(h)} className={`${btn} border-red-500/30 text-red-400 hover:bg-red-500/10`}><Trash2 className="w-3.5 h-3.5" /> O'chirish</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
EOF_2
mkdir -p src/pages
cat > src/pages/AdminPanel.jsx <<'EOF_3'
import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import AdminLogin from '../components/AdminLogin';
import { Globe, ChevronDown, UserPlus, Users, LogOut, Trash2, ShieldCheck, KeyRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { api } from '../api';

export default function AdminPanel() {
  const { t, i18n } = useTranslation();
  const [isLangOpen, setIsLangOpen] = useState(false);
  const { user, loading, logout } = useAuth();
  const [doctors, setDoctors] = useState([]);
  const [form, setForm] = useState({ name: '', specialty: '', phone: '' });
  const [created, setCreated] = useState(null); // yangi shifokor login/paroli (bir marta ko'rsatiladi)
  const [error, setError] = useState('');
  const [hospital, setHospital] = useState(null);
  const isAdmin = user?.role === 'admin';

  const loadDoctors = useCallback(() => {
    api.get('/admin/doctors').then((d) => setDoctors(d.doctors)).catch((e) => setError(e.message));
    api.get('/admin/hospital').then((d) => setHospital(d.hospital)).catch(() => {});
  }, []);

  useEffect(() => { if (isAdmin) loadDoctors(); }, [isAdmin, loadDoctors]);

  const addDoctor = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const res = await api.post('/admin/doctors', form);
      setCreated(res.credentials);
      setForm({ name: '', specialty: '', phone: '' });
      loadDoctors();
    } catch (err) { setError(err.message); }
  };

  const removeDoctor = async (id) => {
    if (!window.confirm("Shifokor va uning barcha bemorlari o'chiriladi. Davom etasizmi?")) return;
    try { await api.del(`/admin/doctors/${id}`); loadDoctors(); } catch (err) { setError(err.message); }
  };

  const resetDoctorPassword = async (id) => {
    if (!window.confirm('Shifokorga yangi parol yaratilsinmi? Eski parol ishlamay qoladi.')) return;
    try { const res = await api.post(`/admin/doctors/${id}/reset-password`, {}); setCreated(res.credentials); } catch (err) { setError(err.message); }
  };

  const changeLanguage = (lng) => {
    i18n.changeLanguage(lng);
    setIsLangOpen(false);
  };

  if (loading) return <div className="min-h-screen bg-slate-950" />;
  if (!isAdmin) return <AdminLogin />;

  return (
    <div className="min-h-screen relative overflow-hidden bg-slate-950 font-sans text-white">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-blue-900/40 via-slate-950 to-slate-950"></div>
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-cyan-500/20 rounded-full blur-[120px] animate-pulse"></div>

      <header className="relative z-50 flex justify-between items-center p-6 bg-slate-900/60 backdrop-blur-md border-b border-white/10">
        <h1 className="text-2xl font-black tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-blue-600">Sog'lom Mahalla - Admin</h1>

        <div className="flex items-center gap-4">
          <Link to="/doctor" className="text-sm font-bold text-blue-400 hover:text-white transition-all bg-blue-500/10 px-4 py-2 rounded-xl border border-blue-500/20">Doktor Panel</Link>
          <Link to="/patient" className="text-sm font-bold text-orange-400 hover:text-white transition-all bg-orange-500/10 px-4 py-2 rounded-xl border border-orange-500/20">Bemor Panel</Link>

          <div className="relative z-50">
            <button onClick={() => setIsLangOpen(!isLangOpen)} className="flex items-center gap-2 px-4 py-2 bg-slate-800/80 rounded-full border border-cyan-500/30 hover:bg-slate-700 transition-all">
              <Globe className="w-5 h-5 text-cyan-400 animate-[spin_4s_linear_infinite]" />
              <span className="uppercase text-sm font-bold text-cyan-100">{i18n.language}</span>
              <ChevronDown className={`w-4 h-4 text-cyan-100 transition-transform ${isLangOpen ? 'rotate-180' : ''}`} />
            </button>
            {isLangOpen && (
              <div className="absolute right-0 mt-2 w-44 bg-slate-800 border border-cyan-500/40 rounded-xl shadow-2xl overflow-hidden z-50">
                <button onClick={() => changeLanguage('uz')} className="w-full text-left px-4 py-3 hover:bg-cyan-500/20 text-sm border-b border-white/5">🇺🇿 O'zbekcha</button>
                <button onClick={() => changeLanguage('ru')} className="w-full text-left px-4 py-3 hover:bg-cyan-500/20 text-sm border-b border-white/5">🇷🇺 Русский</button>
                <button onClick={() => changeLanguage('en')} className="w-full text-left px-4 py-3 hover:bg-cyan-500/20 text-sm">🇬🇧 English</button>
              </div>
            )}
          </div>

          <button onClick={logout} className="flex items-center gap-2 px-4 py-2 bg-red-500/10 text-red-400 border border-red-500/30 rounded-xl hover:bg-red-500/20 transition-all">
            <LogOut className="w-5 h-5" /> Chiqish
          </button>
        </div>
      </header>

      <main className="relative z-10 p-6 max-w-7xl mx-auto mt-4">
        <div className="flex justify-between items-center mb-10">
          <div>
            <h1 className="text-4xl font-black text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 to-blue-500 drop-shadow-[0_0_15px_rgba(6,182,212,0.6)]">{t('admin_panel')}</h1>
            <p className="text-slate-400 mt-2">Vrachlarni ro'yxatga olish va tizimni boshqarish</p>
          </div>
        </div>

        {hospital && (
          <div className={`mb-6 p-4 rounded-2xl text-sm border ${hospital.expired ? 'bg-red-500/10 border-red-500/30 text-red-200' : hospital.plan === 'pro' ? 'bg-amber-500/10 border-amber-500/30 text-amber-100' : 'bg-cyan-500/10 border-cyan-500/30 text-cyan-100'}`}>
            <p className="font-bold">{hospital.name}: {hospital.plan === 'pro' ? 'Pro tarif' : 'Sinov tarifi'}{hospital.expired ? ' (muddati tugagan)' : hospital.daysLeft != null ? ` (${hospital.daysLeft} kun qoldi)` : ''}</p>
            <p className="text-xs mt-1 opacity-90">
              Shifokorlar: {hospital.maxDoctors == null ? hospital.usage.doctors : `${hospital.usage.doctors}/${hospital.maxDoctors}`} · Bemorlar: {hospital.maxPatients == null ? hospital.usage.patients : `${hospital.usage.patients}/${hospital.maxPatients}`}
              {hospital.plan !== 'pro' && " · Cheksiz imkoniyat uchun Pro tarifga o'ting: yetkazib beruvchi bilan bog'laning."}
            </p>
          </div>
        )}
        {error && <div className="bg-red-500/20 text-red-400 p-3 rounded-xl mb-6 text-sm border border-red-500/30">{error}</div>}
        {created && (
          <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 p-4 rounded-2xl mb-6 text-sm">
            <p className="font-bold mb-1">Kirish ma'lumotlarini shifokorga bering (parol qayta ko'rsatilmaydi):</p>
            <p className="font-mono">Login: {created.login} &nbsp; Parol: {created.password}</p>
            <button onClick={() => setCreated(null)} className="mt-2 text-xs underline">Yopish</button>
          </div>
        )}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="bg-slate-900/50 backdrop-blur-xl border border-cyan-500/20 p-8 rounded-3xl shadow-lg relative overflow-hidden group">
            <h2 className="text-xl font-bold flex items-center gap-3 mb-6 text-cyan-300"><UserPlus className="w-6 h-6" /> Yangi Vrach Qo'shish</h2>
            <form onSubmit={addDoctor} className="space-y-5">
              <input type="text" required placeholder="F.I.Sh (Dr. Sobir Alimov)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full bg-slate-950/50 border border-slate-700 rounded-xl p-4 text-sm focus:border-cyan-500 outline-none placeholder-slate-500 text-white" />
              <input type="text" required placeholder="Mutaxassisligi (Kardiolog)" value={form.specialty} onChange={(e) => setForm({ ...form, specialty: e.target.value })} className="w-full bg-slate-950/50 border border-slate-700 rounded-xl p-4 text-sm focus:border-cyan-500 outline-none placeholder-slate-500 text-white" />
              <input type="tel" required placeholder="Telefon raqam (+998 90 123 45 67)" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full bg-slate-950/50 border border-slate-700 rounded-xl p-4 text-sm focus:border-cyan-500 outline-none placeholder-slate-500 text-white" />
              <button type="submit" className="w-full py-4 bg-gradient-to-r from-cyan-500 to-blue-600 rounded-xl font-bold shadow-lg hover:shadow-cyan-500/50 transition-all transform hover:-translate-y-1">Ro'yxatga Olish</button>
            </form>
          </div>

          <div className="bg-slate-900/50 backdrop-blur-xl border border-cyan-500/20 p-8 rounded-3xl shadow-lg">
            <h2 className="text-xl font-bold flex items-center gap-3 mb-6 text-cyan-300"><Users className="w-6 h-6" /> Vrachlar ({doctors.length})</h2>
            <div className="space-y-3">
              {doctors.length === 0 && <p className="text-slate-500 text-center py-6">Hozircha shifokorlar yo'q.</p>}
              {doctors.map((d) => (
                <div key={d.id} className="bg-slate-950/60 border border-slate-700/50 rounded-2xl p-5 flex justify-between items-center">
                  <div className="flex items-center gap-4">
                    <div className="w-14 h-14 bg-cyan-500/10 rounded-full flex items-center justify-center text-cyan-400 border border-cyan-500/30"><ShieldCheck className="w-7 h-7" /></div>
                    <div>
                      <h3 className="font-bold text-white text-lg">{d.name}</h3>
                      <p className="text-xs text-slate-400">{d.specialty} · {d.phone}</p>
                      <p className="text-xs text-slate-500 mt-1">Bemorlar: {d.patient_count} · Reyting: {d.avg_rating ? `${d.avg_rating}/5` : "yo'q"}</p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                  <button onClick={() => resetDoctorPassword(d.id)} title="Yangi parol" className="p-3 bg-slate-500/10 text-slate-300 rounded-xl hover:bg-slate-600 hover:text-white transition-all"><KeyRound className="w-5 h-5" /></button>
                  <button onClick={() => removeDoctor(d.id)} className="p-3 bg-red-500/10 text-red-400 rounded-xl hover:bg-red-500 hover:text-white transition-all"><Trash2 className="w-5 h-5" /></button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
EOF_3
mkdir -p server/test
cat > server/test/api.test.js <<'EOF_4'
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
EOF_4
echo "u3 tayyor"
