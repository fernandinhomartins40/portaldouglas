import { defineConfig } from 'vitest/config';

// Roda os testes de todos os pacotes que têm vitest.config.ts. Cada pacote também roda sozinho.
export default defineConfig({
  test: { projects: ['packages/*/vitest.config.ts', 'apps/*/vitest.config.ts'] },
});
