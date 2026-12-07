import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

// Alguns ambientes de teste não trazem crypto.randomUUID.
if (!globalThis.crypto?.randomUUID) {
  globalThis.crypto = { ...(globalThis.crypto || {}), randomUUID: () => `test-${Math.random().toString(16).slice(2)}-${Date.now()}` };
}

// O Recharts (gráficos) precisa de ResizeObserver, que o jsdom não tem.
globalThis.ResizeObserver = globalThis.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };

afterEach(() => {
  cleanup();
  localStorage.clear();
});
