import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { condicoesCliente } from '../../vitest.shared';

/** Painel da redação, servido pelo nginx em /painel/ (build estático em dist/). Em dev, /api e /midia vão para a API. */
const api = process.env.API_URL ?? 'http://localhost:3000';

export default defineConfig({
  base: '/painel/',
  resolve: { conditions: condicoesCliente },
  plugins: [react()],
  server: { port: 5174, proxy: { '/api': api, '/midia': api } },
  build: { target: 'es2022', sourcemap: false },
});
