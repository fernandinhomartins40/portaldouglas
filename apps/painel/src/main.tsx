import '@fontsource-variable/archivo/wdth.css';
import '@fontsource-variable/archivo/wdth-italic.css';
import '@fontsource-variable/literata/index.css';
import './estilo.css';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cores, nomeVar } from '@pd/tokens';
import { ErroApi } from './api';
import { Layout } from './Layout';
import { Portao } from './Sessao';
import { Editor } from './paginas/Editor';
import { FormFalecimento } from './paginas/Falecimento';
import { Materias } from './paginas/Materias';

// Pelo CSSOM (e não por <style> inline) para não depender de 'unsafe-inline' na CSP.
for (const [nome, valor] of Object.entries(cores)) document.documentElement.style.setProperty(nomeVar(nome), valor);

const Anuncios = lazy(() => import('./paginas/anuncios'));

/** Sessão expirou no meio do uso: o portão volta para a tela de entrar. */
const aoErrar = (e: unknown) => {
  if (e instanceof ErroApi && e.status === 401) void cliente.invalidateQueries({ queryKey: ['sessao'] });
};
const cliente = new QueryClient({
  queryCache: new QueryCache({ onError: aoErrar }),
  mutationCache: new MutationCache({ onError: aoErrar }),
  defaultOptions: {
    queries: {
      retry: (n, e) => n < 2 && !(e instanceof ErroApi && e.status > 0 && e.status < 500),
      refetchOnWindowFocus: false,
    },
  },
});

createRoot(document.getElementById('raiz')!).render(
  <StrictMode>
    <QueryClientProvider client={cliente}>
      <BrowserRouter basename="/painel">
        <Portao>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<Navigate to="/materias" replace />} />
              <Route path="materias" element={<Materias />} />
              <Route path="materias/nova" element={<Editor />} />
              <Route path="materias/:id" element={<Editor />} />
              <Route path="falecimentos/novo" element={<FormFalecimento />} />
              <Route path="falecimentos/:id" element={<FormFalecimento />} />
              <Route
                path="anuncios/*"
                element={
                  <Suspense fallback={<p className="carregando">Carregando…</p>}>
                    <Anuncios />
                  </Suspense>
                }
              />
              <Route path="*" element={<p className="vazio">Esta página não existe.</p>} />
            </Route>
          </Routes>
        </Portao>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
