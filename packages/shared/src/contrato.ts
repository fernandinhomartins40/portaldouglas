/** Contrato público entre a API e os clientes (portal, painel, app). Datas em ISO 8601 (UTC). */
import { z } from 'zod';
import { PAPEIS } from './papeis.js';

export const NOME_COOKIE_SESSAO = 'pd_sessao';
/** Toda mutação do navegador manda este cabeçalho com valor "1" (anti-CSRF). */
export const HEADER_CSRF = 'x-pd-csrf';

export const ORIGENS = ['blogger', 'redacao', 'assessoria', 'leitor'] as const;
export const STATUS_MATERIA = ['rascunho', 'revisao', 'agendada', 'publicada'] as const;

const data = z.string().datetime();
const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const Cidade = z.object({ slug, nome: z.string(), uf: z.string().length(2) });
export type Cidade = z.infer<typeof Cidade>;
export const Editoria = z.object({ slug, nome: z.string(), ordem: z.number().int() });
export type Editoria = z.infer<typeof Editoria>;

export const POSICOES_ANUNCIO = ['lateral', 'faixa'] as const;
export const Anuncio = z.object({
  slug,
  anunciante: z.string(),
  /** O que está escrito na arte (texto alternativo da imagem). */
  texto: z.string(),
  /** Caminho no próprio site ou https:// */
  imagemUrl: z.string(),
  largura: z.number().int(),
  altura: z.number().int(),
  link: z.string().nullable(),
  posicao: z.enum(POSICOES_ANUNCIO),
});
export type Anuncio = z.infer<typeof Anuncio>;

export const MateriaResumo = z.object({
  id: z.string().uuid(),
  /** Caminho igual ao do Blogger: /AAAA/MM/slug.html */
  url: z.string().regex(/^\/\d{4}\/\d{2}\/[^/]+\.html$/),
  titulo: z.string(),
  resumo: z.string(),
  capaUrl: z.string().nullable(),
  cidade: z.object({ slug: z.string(), nome: z.string() }).nullable(),
  editoria: z.object({ slug: z.string(), nome: z.string() }),
  plantao: z.boolean(),
  patrocinada: z.boolean(),
  publicadaEm: data,
});
export type MateriaResumo = z.infer<typeof MateriaResumo>;

export const Materia = MateriaResumo.extend({
  corpoHtml: z.string(),
  tags: z.array(z.string()),
  autor: z.object({ nome: z.string() }),
  atualizadaEm: data,
  origem: z.enum(ORIGENS),
});
export type Materia = z.infer<typeof Materia>;

/** shortcut: falecimento é a matéria da editoria "falecimentos"; vira obituário estruturado na onda 2. */
export const FalecimentoResumo = MateriaResumo;
export type FalecimentoResumo = MateriaResumo;

export const Home = z.object({
  /** Matéria de plantão mais recente das últimas 6 h. */
  plantao: Materia.nullable(),
  /** null só com o banco vazio (ou cidade sem matérias). */
  manchete: Materia.nullable(),
  destaques: z.array(Materia),
  /** Publicadas nas últimas 36 h, da mais nova para a mais antiga. */
  linhaDoDia: z.array(MateriaResumo),
  porCidade: z.array(z.object({ cidade: Cidade, materias: z.array(MateriaResumo) })),
  falecimentos: z.array(FalecimentoResumo),
});
export type Home = z.infer<typeof Home>;

export const ListaMaterias = z.object({ itens: z.array(MateriaResumo), proximo: z.string().nullable() });
export type ListaMaterias = z.infer<typeof ListaMaterias>;

export const ConsultaHome = z.object({ cidade: slug.optional() });
export const ConsultaMaterias = z.object({
  cidade: slug.optional(),
  editoria: slug.optional(),
  tag: z.string().min(1).max(80).optional(),
  cursor: z.string().max(200).optional(),
  limite: z.coerce.number().int().min(1).max(50).default(20),
});
export type ConsultaMaterias = z.infer<typeof ConsultaMaterias>;
export const ParamsMateria = z.object({
  ano: z.string().regex(/^\d{4}$/),
  mes: z.string().regex(/^(0[1-9]|1[0-2])$/),
  /** Aceita com ou sem o ".html" do final. */
  slug: z.string().regex(/^[^/]+$/).max(300),
});

export const Login = z.object({
  email: z.string().trim().toLowerCase().email('Informe um e-mail válido.'),
  senha: z.string().min(1, 'Informe a senha.').max(200),
});
export type Login = z.infer<typeof Login>;

export const UsuarioSessao = z.object({
  id: z.string().uuid(),
  nome: z.string(),
  email: z.string(),
  papel: z.enum(PAPEIS),
});
export type UsuarioSessao = z.infer<typeof UsuarioSessao>;
export const SessaoResposta = z.object({ usuario: UsuarioSessao });
export type SessaoResposta = z.infer<typeof SessaoResposta>;
