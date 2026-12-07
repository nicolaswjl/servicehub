import { api, getErrorMessage } from '../services/api.js';

// O CSV exige login, então não dá para ser um link simples: baixamos pelo axios e salvamos como arquivo.
// Em caso de erro lança Error com a mensagem da API (com responseType "blob", o corpo do erro também vem como Blob).
export async function downloadCsv(path, params, filename) {
  try {
    const res = await api.get(path, { params: { ...params, format: 'csv' }, responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  } catch (err) {
    let message = getErrorMessage(err);
    if (err.response?.data instanceof Blob) {
      try { message = JSON.parse(await err.response.data.text()).message || message; } catch { /* mantém a mensagem padrão */ }
    }
    throw new Error(message);
  }
}
