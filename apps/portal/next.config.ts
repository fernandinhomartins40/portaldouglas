import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const config: NextConfig = {
  // Imagem Docker enxuta (A4); o rastreamento parte da raiz do monorepo.
  output: 'standalone',
  outputFileTracingRoot: fileURLToPath(new URL('../../', import.meta.url)),
  // @pd/tokens é publicado como TypeScript puro.
  transpilePackages: ['@pd/tokens'],
  poweredByHeader: false,
};

export default config;
