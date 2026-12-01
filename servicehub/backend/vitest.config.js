import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    setupFiles: ['./tests/setup.js'],
    // Os testes de integração usam o mesmo banco, então rodam um arquivo por vez.
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});
