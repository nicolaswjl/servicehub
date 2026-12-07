import axios from 'axios';

const baseURL = import.meta.env.VITE_API_URL || 'http://localhost:3333';

// Cliente HTTP único: todas as chamadas à API passam por aqui.
export const api = axios.create({ baseURL });

// ---------- Armazenamento da sessão ----------
// Guardamos os dois tokens no localStorage para a pessoa continuar logada ao recarregar a página.
// (Trade-off conhecido: localStorage é acessível por scripts da própria página; por isso o
// backend usa tokens de acesso curtos e o frontend nunca injeta HTML vindo da API.)
const KEY = 'servicehub.session';

export const session = {
  get() {
    try {
      return JSON.parse(localStorage.getItem(KEY)) || null;
    } catch {
      return null;
    }
  },
  set(tokens) {
    localStorage.setItem(KEY, JSON.stringify({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken }));
  },
  clear() {
    localStorage.removeItem(KEY);
  },
};

// O AuthContext registra aqui o que fazer quando a sessão não pode mais ser renovada.
let onSessionExpired = () => {};
export const setSessionExpiredHandler = (fn) => {
  onSessionExpired = fn;
};

// ---------- Envia o token em toda requisição ----------
api.interceptors.request.use((config) => {
  const s = session.get();
  if (s?.accessToken && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${s.accessToken}`;
  }
  return config;
});

// ---------- Renovação automática do token ----------
// IMPORTANTE: o backend troca o refresh token a cada uso e, se um token já usado aparece de novo,
// ENCERRA TODAS AS SESSÕES (proteção contra roubo). Por isso só pode existir UMA renovação por vez:
//  - dentro desta aba: uma única promessa compartilhada (refreshPromise);
//  - entre abas: um "lock" do navegador (Web Locks), conferindo se outra aba já renovou.
let refreshPromise = null;

async function doRefresh(usedRefreshToken) {
  const { data } = await axios.post(`${baseURL}/auth/refresh`, { refreshToken: usedRefreshToken });
  session.set(data);
  return data.accessToken;
}

function refreshAccessToken() {
  if (refreshPromise) return refreshPromise;

  const startedWith = session.get()?.refreshToken;
  if (!startedWith) return Promise.reject(new Error('Sem sessão'));

  const run = async () => {
    // Outra aba pode ter renovado enquanto esperávamos o lock: então só usamos o token novo.
    const current = session.get();
    if (!current) throw new Error('Sem sessão');
    if (current.refreshToken !== startedWith) return current.accessToken;
    return doRefresh(current.refreshToken);
  };

  const locked = typeof navigator !== 'undefined' && navigator.locks
    ? navigator.locks.request('servicehub-refresh', run)
    : run();

  refreshPromise = Promise.resolve(locked).finally(() => {
    refreshPromise = null;
  });
  return refreshPromise;
}

const isAuthRoute = (url = '') => /\/auth\/(login|register|register-company|refresh|logout)/.test(url);

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    const status = error.response?.status;

    if (status !== 401 || !original || original._retried || isAuthRoute(original.url)) {
      return Promise.reject(error);
    }
    if (!session.get()?.refreshToken) return Promise.reject(error);

    original._retried = true;
    try {
      const accessToken = await refreshAccessToken();
      original.headers.Authorization = `Bearer ${accessToken}`;
      return api(original);
    } catch (refreshError) {
      session.clear();
      onSessionExpired();
      return Promise.reject(error);
    }
  }
);

// ---------- Mensagens de erro para a tela ----------
// A API responde { message } e, em erros de validação, { message, errors: [{ campo, mensagem }] }.
export function getErrorMessage(error, fallback = 'Algo deu errado. Tente novamente.') {
  if (!error) return '';
  if (!error.response) {
    return 'Não foi possível falar com o servidor. Verifique se o backend está rodando.';
  }
  const { message, errors } = error.response.data || {};
  if (Array.isArray(errors) && errors.length > 0) {
    const detalhes = errors.map((e) => e.mensagem).join(' • ');
    return `${message || 'Dados inválidos'}: ${detalhes}`;
  }
  return message || fallback;
}
