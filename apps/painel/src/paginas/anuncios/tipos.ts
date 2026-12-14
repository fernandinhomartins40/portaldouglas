/** Respostas de /api/anuncios (apps/api/src/rotas/anuncios.ts). Datas de dia em AAAA-MM-DD (Brasília). */
export type Posicao = 'faixa' | 'lateral';
export type TipoAnuncio = 'comercial' | 'institucional';

export interface Anunciante {
  id: number;
  nome: string;
  contato: string;
  whatsapp: string | null;
  documento: string | null;
  anuncios: number;
}

export interface Anuncio {
  id: number;
  slug: string;
  anuncianteId: number | null;
  anunciante: string;
  texto: string;
  imagemUrl: string;
  largura: number;
  altura: number;
  link: string | null;
  whatsapp: string | null;
  posicao: Posicao;
  tipo: TipoAnuncio;
  cidades: string[];
  editorias: string[];
  inicio: string | null;
  fim: string | null;
  ordem: number;
  ativo: boolean;
  visualizacoes: number;
  cliques: number;
}

export interface PeriodoEleitoral {
  id: number;
  nome: string;
  inicio: string;
  fim: string;
}

export interface ListaAnuncios {
  de: string;
  ate: string;
  periodoEleitoral: PeriodoEleitoral | null;
  itens: Anuncio[];
}

export type StatusCobranca = 'pendente' | 'paga' | 'cancelada';

export interface Cobranca {
  id: string;
  metodo: 'pix_manual' | 'asaas';
  txid: string;
  valorCentavos: number;
  inicio: string;
  fim: string;
  status: StatusCobranca;
  pagaEm: string | null;
  observacao: string;
  criadoEm: string;
  anuncio: { id: number; slug: string; texto: string; posicao: Posicao };
  anunciante: { id: number; nome: string; whatsapp: string | null } | null;
  pixCopiaECola: string;
  /** data:image/png;base64,... */
  qrCode: string;
  whatsappUrl: string | null;
}

export interface ConfigPix {
  pix: { chave: string; nome: string; cidade: string; tipo: string | null } | null;
  asaas: boolean;
}

export interface Relatorio {
  anunciante: { id: number; nome: string };
  de: string;
  ate: string;
  total: { visualizacoes: number; cliques: number };
  anuncios: { slug: string; texto: string; posicao: Posicao; visualizacoes: number; cliques: number }[];
  dias: { dia: string; visualizacoes: number; cliques: number }[];
  cobrancas: { id: string; anuncio: string; valorCentavos: number; inicio: string; fim: string; status: StatusCobranca; pagaEm: string | null; observacao: string }[];
  totalPagoCentavos: number;
}

export interface Ref {
  slug: string;
  nome: string;
}
