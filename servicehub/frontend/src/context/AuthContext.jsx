import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, session, setSessionExpiredHandler } from '../services/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  // "loading" fica true enquanto descobrimos se já existe uma sessão válida (ao abrir/recarregar a página).
  const [loading, setLoading] = useState(Boolean(session.get()));

  const clearSession = useCallback(() => {
    session.clear();
    setUser(null);
  }, []);

  // Se a renovação do token falhar em qualquer tela, volta para o login.
  useEffect(() => {
    setSessionExpiredHandler(clearSession);
  }, [clearSession]);

  // Ao abrir a página: se há token guardado, pergunta à API quem é o usuário.
  // (Se o token de acesso expirou, o interceptor do api.js renova sozinho.)
  useEffect(() => {
    if (!session.get()) return;
    let cancelled = false;
    api
      .get('/auth/me')
      .then((res) => !cancelled && setUser(res.data.user))
      .catch((err) => {
        // Só descarta a sessão se foi realmente recusada; erro de rede não desloga.
        if (!cancelled && err.response?.status === 401) clearSession();
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [clearSession]);

  const login = useCallback(async ({ companySlug, email, password }) => {
    const { data } = await api.post('/auth/login', { companySlug, email, password });
    session.set(data);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    const s = session.get();
    clearSession();
    if (s?.refreshToken) {
      try {
        await api.post('/auth/logout', { refreshToken: s.refreshToken });
      } catch {
        /* a sessão local já foi encerrada; se o servidor não respondeu, o token expira sozinho */
      }
    }
  }, [clearSession]);

  // Trocar a senha encerra todas as sessões no servidor e devolve tokens novos para esta aba.
  const changePassword = useCallback(async ({ currentPassword, newPassword }) => {
    const { data } = await api.post('/auth/change-password', { currentPassword, newPassword });
    session.set(data);
    setUser(data.user);
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, logout, changePassword, setUser }),
    [user, loading, login, logout, changePassword]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth precisa estar dentro de <AuthProvider>');
  return ctx;
}
