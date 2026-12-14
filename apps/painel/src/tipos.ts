/** Respostas da API da redação (apps/api/src/rotas/redacao.ts e auth.ts). */
import type { UsuarioSessao } from '@pd/shared';

export type { Cidade, Editoria } from '@pd/shared';

export interface Sessao {
  usuario: UsuarioSessao;
  /** O que falta no login em duas etapas. */
  doisFatores: 'ativar' | 'verificar' | null;
}

export type Status = 'rascunho' | 'revisao' | 'agendada' | 'publicada';
export type Acao = 'rascunho' | 'publicar' | 'agendar';

export interface ItemLista {
  id: string;
  titulo: string;
  url: string;
  status: Status;
  capaUrl: string | null;
  cidade: string | null;
  editoria: string;
  plantao: boolean;
  patrocinada: boolean;
  falecimento: boolean;
  publicadaEm: string | null;
  atualizadaEm: string;
}
export interface Lista {
  itens: ItemLista[];
  total: number;
  pagina: number;
  porPagina: number;
}

export interface Falecimento {
  nome: string;
  idade: number | null;
  cidadeSlug: string | null;
  velorioEm: string | null;
  velorioLocal: string | null;
  sepultamentoEm: string | null;
  sepultamentoLocal: string | null;
  fotoUrl: string | null;
}

export interface Materia {
  id: string;
  titulo: string;
  resumo: string;
  corpoHtml: string;
  capaUrl: string | null;
  cidadeSlug: string | null;
  editoriaSlug: string;
  tags: string[];
  plantao: boolean;
  patrocinada: boolean;
  url: string;
  status: Status;
  publicadaEm: string | null;
  atualizadaEm: string;
  origem: string;
  falecimento: Falecimento | null;
}

/** Contrato do A6: POST /api/redacao/ia/montar */
export interface MontagemIa {
  titulo: string;
  resumo: string;
  corpoHtml: string;
  cidadeSlug: string | null;
  editoriaSlug: string;
  tags: string[];
  avisos: string[];
}
