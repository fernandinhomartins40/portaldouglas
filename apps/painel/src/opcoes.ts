import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import type { Cidade, Editoria } from './tipos';

/** Cidades e editorias da API pública (mudam raramente). */
export function useOpcoes() {
  const cidades = useQuery({ queryKey: ['cidades'], queryFn: () => api<Cidade[]>('/api/public/cidades'), staleTime: Infinity });
  const editorias = useQuery({ queryKey: ['editorias'], queryFn: () => api<Editoria[]>('/api/public/editorias'), staleTime: Infinity });
  return { cidades: cidades.data ?? [], editorias: editorias.data ?? [] };
}
