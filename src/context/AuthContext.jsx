import React, { createContext, useState, useContext, useEffect, useCallback } from 'react';
import { api, tokenStore } from '../api';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(!!tokenStore.get());

  // Sahifa yangilanganda token bo'yicha sessiyani tiklash
  useEffect(() => {
    if (!tokenStore.get()) return;
    api.get('/auth/me')
      .then(({ user }) => setUser(user))
      .catch(() => tokenStore.clear())
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (loginValue, password, role) => {
    const data = await api.post('/auth/login', { login: loginValue, password, role });
    tokenStore.set(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(() => {
    tokenStore.clear();
    setUser(null);
  }, []);

  return <AuthContext.Provider value={{ user, loading, login, logout }}>{children}</AuthContext.Provider>;
};

export const useAuth = () => useContext(AuthContext);
