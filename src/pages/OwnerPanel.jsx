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
