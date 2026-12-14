import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const config: NextConfig = {
  // Imagem Docker enxuta (A4); o rastreamento parte da raiz do monorepo.
  output: 'standalone',
  outputFileTracingRoot: fileURLToPath(new URL('../../', import.meta.url)),
  // @pd/tokens é publicado como TypeScript puro.
  transpilePackages: ['@pd/tokens'],
  poweredByHeader: false,
  // Painel da redação: arquivos em public/painel (copiados no build da imagem). Rota do painel (sem ponto no nome)
  // vai para o index.html antes das rotas do site, senão /painel/a/b cairia em /[ano]/[mes]/[slug].
  async rewrites() {
    return { beforeFiles: [{ source: '/painel/:caminho([^.]*)', destination: '/painel/index.html' }, { source: '/painel', destination: '/painel/index.html' }], afterFiles: [], fallback: [] };
  },

};

export default config;
