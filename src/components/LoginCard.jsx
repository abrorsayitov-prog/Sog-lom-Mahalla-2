import React, { useState } from 'react';
import { Lock, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

// Uchala panel uchun umumiy kirish formasi. `theme` — Tailwind klasslari (statik satrlar bo'lishi kerak).
export default function LoginCard({ role, title, subtitle, loginPlaceholder, theme, footer }) {
  const { login } = useAuth();
  const [loginValue, setLoginValue] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(loginValue, password, role);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const input = `w-full bg-slate-800 text-white p-3 pl-10 rounded-xl outline-none border border-slate-700 ${theme.focus}`;

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950 p-4">
      <div className={`p-8 bg-slate-900 border ${theme.border} rounded-3xl w-full max-w-md shadow-2xl`}>
        <h1 className={`text-3xl font-black text-center mb-2 ${theme.title}`}>{title}</h1>
        {subtitle && <p className="text-center text-slate-400 text-sm mb-6">{subtitle}</p>}
        {error && <div className="bg-red-500/20 text-red-400 p-3 rounded-xl mb-4 text-sm text-center border border-red-500/30">{error}</div>}
        <form onSubmit={submit} className="space-y-4">
          <div className="relative">
            <User className={`absolute left-3 top-3.5 w-5 h-5 ${theme.icon}`} />
            <input type="text" autoComplete="username" placeholder={loginPlaceholder} value={loginValue} onChange={(e) => setLoginValue(e.target.value)} className={input} required />
          </div>
          <div className="relative">
            <Lock className={`absolute left-3 top-3.5 w-5 h-5 ${theme.icon}`} />
            <input type="password" autoComplete="current-password" placeholder="Parol" value={password} onChange={(e) => setPassword(e.target.value)} className={input} required />
          </div>
          <button type="submit" disabled={busy} className={`w-full text-white font-bold p-3 rounded-xl transition-all disabled:opacity-60 ${theme.button}`}>
            {busy ? 'Kirilmoqda...' : 'Kirish'}
          </button>
        </form>
        {footer && <div className="mt-6 text-center">{footer}</div>}
      </div>
    </div>
  );
}
