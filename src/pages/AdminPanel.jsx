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
