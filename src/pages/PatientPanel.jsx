import React, { useState, useEffect } from 'react';
import LoginCard from '../components/LoginCard';
import { useAuth } from '../context/AuthContext';
import { api } from '../api';
import { Link, useNavigate } from 'react-router-dom';
import { Globe, ChevronDown, LogOut, Pill, Star, Phone, CheckCircle, XCircle, MessageSquare, Utensils } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export default function PatientPanel() {
  const { t, i18n } = useTranslation();
  const [isLangOpen, setIsLangOpen] = useState(false);
  const { user: authUser, loading, logout } = useAuth();
  const [data, setData] = useState(null);
  const [rating, setRating] = useState(4);
  const [comment, setComment] = useState('');
  const [notice, setNotice] = useState('');
  const isPatient = authUser?.role === 'patient';
  const user = data?.plan; // dori rejasi (medicine, time, diet, taken)

  useEffect(() => {
    if (!isPatient) { setData(null); return; }
    api.get('/patient/me').then(setData).catch((e) => setNotice(e.message));
  }, [isPatient]);

  const toggleTaken = async () => {
    try { setData(await api.post('/patient/taken', { taken: !user.taken })); } catch (e) { setNotice(e.message); }
  };

  const sendReview = async () => {
    try {
      await api.post('/patient/review', { rating, comment });
      setComment('');
      setNotice('Rahmat! Fikringiz yuborildi.');
    } catch (e) { setNotice(e.message); }
  };

  const changeLanguage = (lng) => {
    i18n.changeLanguage(lng);
    setIsLangOpen(false);
  };

  if (loading) return <div className="min-h-screen bg-slate-950" />;

  // Bemor kirmagan bo'lsa, Kirish oynasini ko'rsatamiz (ID va parolni doktor beradi)
  if (!isPatient) {
    return (
      <LoginCard
        role="patient"
        title="Tizimga Kirish"
        subtitle="Bemor Portali (ID va parol doktor tomonidan beriladi)"
        loginPlaceholder="Doktor bergan ID (PAT-XXXX)"
        theme={{
          border: 'border-purple-500/30', title: 'text-purple-400', icon: 'text-slate-400',
          focus: 'focus:border-purple-500', button: 'bg-gradient-to-r from-purple-500 to-orange-500 hover:opacity-90',
        }}
        footer={<Link to="/admin" className="text-slate-400 hover:text-white text-sm transition-colors">Admin panelga o'tish</Link>}
      />
    );
  }
  if (!user) return <div className="min-h-screen bg-slate-950 text-slate-400 flex items-center justify-center">{notice || 'Yuklanmoqda...'}</div>;

  // Agar bemor kirgan bo'lsa, asosiy panelni ko'rsatamiz
  return (
    <div className="min-h-screen relative overflow-hidden bg-patient font-sans text-white">
      <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-[600px] h-[600px] bg-orange-500/20 rounded-full blur-[120px] animate-pulse"></div>

      <header className="relative z-50 flex justify-between items-center p-6 bg-slate-900/60 backdrop-blur-md border-b border-purple-500/20">
        <h1 className="text-2xl font-black tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-purple-400 to-orange-400">Sog'lom Mahalla - Bemor</h1>

        <div className="flex items-center gap-4">
          <div className="relative z-50">
            <button onClick={() => setIsLangOpen(!isLangOpen)} className="flex items-center gap-2 px-4 py-2 bg-slate-800/80 rounded-full border border-purple-500/30 hover:bg-slate-700 transition-all">
              <Globe className="w-5 h-5 text-purple-400 animate-[spin_4s_linear_infinite]" />
              <span className="uppercase text-sm font-bold text-purple-100">{i18n.language}</span>
              <ChevronDown className={`w-4 h-4 text-purple-100 transition-transform ${isLangOpen ? 'rotate-180' : ''}`} />
            </button>
            {isLangOpen && (
              <div className="absolute right-0 mt-2 w-44 bg-slate-800 border border-purple-500/40 rounded-xl shadow-2xl overflow-hidden z-50">
                <button onClick={() => changeLanguage('uz')} className="w-full text-left px-4 py-3 hover:bg-purple-500/20 text-sm border-b border-white/5">🇺🇿 O'zbekcha</button>
                <button onClick={() => changeLanguage('ru')} className="w-full text-left px-4 py-3 hover:bg-purple-500/20 text-sm border-b border-white/5">🇷🇺 Русский</button>
                <button onClick={() => changeLanguage('en')} className="w-full text-left px-4 py-3 hover:bg-purple-500/20 text-sm">🇬🇧 English</button>
              </div>
            )}
          </div>

          <button onClick={logout} className="flex items-center gap-2 px-4 py-2 bg-red-500/10 text-red-400 border border-red-500/30 rounded-xl hover:bg-red-500/20 transition-all">
            <LogOut className="w-5 h-5" /> Chiqish
          </button>
        </div>
      </header>

      <main className="relative z-10 p-6 max-w-7xl mx-auto mt-4">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="bg-slate-900/50 backdrop-blur-xl border border-purple-500/20 p-8 rounded-3xl shadow-lg">
            <h2 className="text-xl font-bold flex items-center gap-3 mb-6 text-purple-300"><Pill className="w-6 h-6" /> Mening Dorilarim</h2>
            <div className="bg-slate-950/60 border border-slate-700/50 rounded-2xl p-5 flex justify-between items-center">
              <div>
                <h3 className="font-bold text-white text-lg">{user.medicine}</h3>
                <p className="text-sm text-slate-400">Vaqti: {user.time}</p>
                <p className="text-sm text-slate-500 mt-1 flex items-center gap-1"><Utensils className="w-4 h-4"/> Parxez: {user.diet || "Yo'q"}</p>
              </div>
              {user.taken ? (
                <button onClick={toggleTaken} title="Bosib qaytaring" className="flex items-center gap-2 px-4 py-2 bg-green-500/20 text-green-400 border border-green-500/30 rounded-xl font-bold text-sm"><CheckCircle className="w-4 h-4" /> Ichdim</button>
              ) : (
                <button onClick={toggleTaken} className="flex items-center gap-2 px-4 py-2 bg-red-500/20 text-red-400 border border-red-500/30 rounded-xl font-bold text-sm"><XCircle className="w-4 h-4" /> Ichmadim</button>
              )}
            </div>
          </div>

          <div className="bg-slate-900/50 backdrop-blur-xl border border-orange-500/20 p-8 rounded-3xl shadow-lg">
            <h2 className="text-xl font-bold flex items-center gap-3 mb-6 text-orange-300"><Star className="w-6 h-6" /> Mening Shifokorim</h2>
            <div className="flex items-center gap-4 mb-6 bg-slate-950/40 p-4 rounded-2xl border border-slate-700/50">
              <div className="w-16 h-16 bg-orange-500/20 rounded-full flex items-center justify-center text-orange-400 text-2xl font-bold">D</div>
              <div>
                <h3 className="font-bold text-white text-xl">{data.doctor.name}</h3>
                <p className="text-sm text-slate-400 flex items-center gap-1 mt-1"><Phone className="w-4 h-4" /> {data.doctor.phone}</p>
              </div>
            </div>
            <div className="mb-6">
              <p className="text-sm text-slate-300 mb-2">Shifokorga baho bering:</p>
              <div className="flex gap-2">
                {[1, 2, 3, 4, 5].map((star) => (
                  <Star key={star} onClick={() => setRating(star)} className={`w-8 h-8 cursor-pointer transition-all hover:scale-110 ${star <= rating ? 'text-yellow-400 fill-current' : 'text-slate-600'}`} />
                ))}
              </div>
              <p className="text-xs text-slate-500 mt-2">Reyting: {rating * 20}%</p>
            </div>
            <div>
              <p className="text-sm text-slate-300 mb-2 flex items-center gap-2"><MessageSquare className="w-4 h-4" /> Shikoyat yoki minnatdorchilik:</p>
              <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} placeholder="Fikringizni yozib qoldiring..." className="w-full bg-slate-950/50 border border-slate-700 rounded-xl p-3 text-sm text-white placeholder-slate-500 focus:border-orange-500 outline-none h-24 resize-none"></textarea>
              <button onClick={sendReview} className="mt-3 w-full py-3 bg-gradient-to-r from-purple-500 to-orange-500 rounded-xl font-bold text-white transition-all">Yuborish</button>
              {notice && <p className="text-xs text-slate-400 mt-2">{notice}</p>}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
