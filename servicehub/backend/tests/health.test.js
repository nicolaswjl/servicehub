import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';

describe('GET /health', () => {
  it('responde 200 com status ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('retorna 404 para rota inexistente', async () => {
    const res = await request(app).get('/nao-existe');
    expect(res.status).toBe(404);
  });
});

describe('documentação', () => {
  it('GET /openapi.json devolve o documento da API', async () => {
    const res = await request(app).get('/openapi.json');
    expect(res.status).toBe(200);
    expect(res.body.openapi).toMatch(/^3\./);
    expect(res.body.paths['/auth/login']).toBeTruthy();
  });
});
