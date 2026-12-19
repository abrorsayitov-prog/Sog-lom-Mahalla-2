import React from 'react';
import LoginCard from '../components/LoginCard';

export default function DoctorLogin() {
  return (
    <LoginCard
      role="doctor"
      title="Doktor Kirish"
      subtitle="Login — admin bergan telefon raqamingiz"
      loginPlaceholder="Telefon raqam (998901234567)"
      theme={{
        border: 'border-emerald-500/30', title: 'text-emerald-300', icon: 'text-emerald-400',
        focus: 'focus:border-emerald-400', button: 'bg-emerald-500 hover:bg-emerald-400',
      }}
    />
  );
}
