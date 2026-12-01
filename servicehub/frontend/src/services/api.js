import axios from 'axios';

// Cliente HTTP único: todas as chamadas à API passam por aqui.
export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:3333',
});
