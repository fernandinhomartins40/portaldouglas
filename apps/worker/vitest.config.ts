import { defineConfig } from 'vitest/config';
import { resolvePdNode } from '../../vitest.shared';

export default defineConfig({
  ...resolvePdNode,
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
