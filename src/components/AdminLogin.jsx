import React from 'react';
import LoginCard from './LoginCard';

export default function AdminLogin() {
  return (
    <LoginCard
      role="admin"
      title="Admin Panel"
      subtitle="Tizimni boshqarish uchun kiring"
      loginPlaceholder="Admin login"
      theme={{
        border: 'border-cyan-500/30', title: 'text-cyan-400', icon: 'text-cyan-400',
        focus: 'focus:border-cyan-500', button: 'bg-gradient-to-r from-cyan-500 to-blue-600 hover:opacity-90',
      }}
    />
  );
}
