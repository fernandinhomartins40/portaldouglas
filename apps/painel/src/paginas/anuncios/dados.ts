/** Consultas compartilhadas entre as telas de anúncios. */
import { useQuery } from '@tanstack/react-query';
import { api } from '../../api';
import type { Anunciante, ListaAnuncios, Ref } from './tipos';

export const useAnunciantes = () => useQuery({ queryKey: ['anuncios', 'anunciantes'], queryFn: () => api<Anunciante[]>('/api/anuncios/anunciantes') });

export const useAnuncios = (de?: string, ate?: string) =>
  useQuery({
    queryKey: ['anuncios', 'lista', de, ate],
    queryFn: () => api<ListaAnuncios>(`/api/anuncios${de && ate ? `?de=${de}&ate=${ate}` : ''}`),
  });

export const useRefs = (qual: 'cidades' | 'editorias') =>
  useQuery({ queryKey: [qual], queryFn: () => api<Ref[]>(`/api/public/${qual}`), staleTime: Infinity }).data ?? [];

/** Erro da API em texto para a tela (ErroApi já vem com mensagem pronta). */
export const mensagem = (e: unknown) => (e instanceof Error ? e.message : 'Algo deu errado. Tente de novo.');
export const camposDoErro = (e: unknown): Record<string, string> => (e as { campos?: Record<string, string> } | null)?.campos ?? {};
