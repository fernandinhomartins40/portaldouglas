// Cópia local do contrato público (docs/AGENTES.md). Trocar por @pd/shared quando o A1 publicar os schemas.

export type Ref = { slug: string; nome: string };

export type MateriaResumo = {
  id: string;
  /** Caminho no formato do Blogger: /AAAA/MM/slug.html */
  url: string;
  titulo: string;
  resumo: string;
  capaUrl: string | null;
  cidade: Ref | null;
  editoria: Ref;
  plantao: boolean;
  patrocinada: boolean;
  /** ISO 8601 */
  publicadaEm: string;
};

export type Materia = MateriaResumo & {
  corpoHtml: string;
  tags: string[];
  autor: { nome: string };
  atualizadaEm: string;
  origem: 'blogger' | 'redacao' | 'assessoria' | 'leitor';
};

/** Notas de falecimento são matérias da editoria "falecimentos". */
export type FalecimentoResumo = MateriaResumo;

export type Home = {
  plantao: Materia | null;
  /** null quando o banco ainda está vazio */
  manchete: Materia | null;
  destaques: Materia[];
  linhaDoDia: MateriaResumo[];
  porCidade: { cidade: Ref; materias: MateriaResumo[] }[];
  falecimentos: FalecimentoResumo[];
};

export type Anuncio = {
  slug: string;
  anunciante: string;
  texto: string;
  imagemUrl: string;
  largura: number;
  altura: number;
  link: string | null;
  posicao: 'lateral' | 'faixa';
};

export type Pagina = { itens: MateriaResumo[]; proximo: string | null };

export type FiltroMaterias = {
  cidade?: string;
  editoria?: string;
  tag?: string;
  cursor?: string;
};

export interface PortalData {
  home(cidade?: string): Promise<Home>;
  /** null quando não existe */
  materia(ano: string, mes: string, slug: string): Promise<Materia | null>;
  materias(filtro: FiltroMaterias): Promise<Pagina>;
  cidades(): Promise<Ref[]>;
  editorias(): Promise<Ref[]>;
  /** Vazio quando a API falha: anúncio nunca derruba a notícia. */
  anuncios(): Promise<Anuncio[]>;
}
