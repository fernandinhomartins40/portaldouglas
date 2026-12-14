/**
 * Schema do Portal Douglas (Postgres 16). Mudou aqui? `pnpm db:generate` e suba a migração junto.
 * Datas sempre timestamptz; o fuso de exibição (America/Sao_Paulo) é problema de quem mostra.
 */
import { sql } from 'drizzle-orm';
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { ORIGENS, PAPEIS, POSICOES_ANUNCIO, STATUS_MATERIA } from '@pd/shared';

// precisão de milissegundo: igual ao Date do JS, para o cursor da lista comparar certo.
const ts = (nome: string) => timestamp(nome, { withTimezone: true, mode: 'date', precision: 3 });
const criadoEm = () => ts('criado_em').notNull().defaultNow();

/** Datas em ISO 8601; cidade pelo slug. */
export interface DadosFalecimento {
  nome: string;
  idade: number | null;
  cidadeSlug: string | null;
  velorioEm: string | null;
  velorioLocal: string | null;
  sepultamentoEm: string | null;
  sepultamentoLocal: string | null;
  fotoUrl: string | null;
}

export const papel = pgEnum('papel', PAPEIS);
export const statusMateria = pgEnum('status_materia', STATUS_MATERIA);
export const origemMateria = pgEnum('origem_materia', ORIGENS);
export const tipoMidia = pgEnum('tipo_midia', ['imagem', 'video', 'audio', 'documento']);

export const posicaoAnuncio = pgEnum('posicao_anuncio', POSICOES_ANUNCIO);

export const cidades = pgTable('cidades', {
  id: serial('id').primaryKey(),
  slug: varchar('slug', { length: 80 }).notNull().unique(),
  nome: text('nome').notNull(),
  uf: varchar('uf', { length: 2 }).notNull(),
});

export const editorias = pgTable('editorias', {
  id: serial('id').primaryKey(),
  slug: varchar('slug', { length: 80 }).notNull().unique(),
  nome: text('nome').notNull(),
  ordem: integer('ordem').notNull().default(0),
});

export const usuarios = pgTable(
  'usuarios',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    nome: text('nome').notNull(),
    /** Sempre minúsculo (normalizado na entrada). */
    email: text('email').notNull(),
    senhaHash: text('senha_hash'),
    papel: papel('papel').notNull().default('leitor'),
    desativadoEm: ts('desativado_em'),
    /** Login em duas etapas (TOTP): segredo cifrado (AES-256-GCM com CHAVE_TOTP). */
    totpSegredo: text('totp_segredo'),
    totpAtivadoEm: ts('totp_ativado_em'),
    /** Último passo de 30 s aceito: o mesmo código não vale duas vezes. */
    totpUltimoPasso: integer('totp_ultimo_passo'),
    /** SHA-256 dos códigos de recuperação ainda não usados. */
    totpRecuperacao: text('totp_recuperacao')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    criadoEm: criadoEm(),
  },
  (t) => [uniqueIndex('usuarios_email_uq').on(t.email)],
);

/** Sessão opaca: o cookie leva o token; o banco guarda só o SHA-256 dele. */
export const sessoes = pgTable(
  'sessoes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    usuarioId: uuid('usuario_id')
      .notNull()
      .references(() => usuarios.id, { onDelete: 'cascade' }),
    tokenHash: varchar('token_hash', { length: 64 }).notNull(),
    expiraEm: ts('expira_em').notNull(),
    ultimoUsoEm: ts('ultimo_uso_em').notNull().defaultNow(),
    ip: text('ip'),
    userAgent: text('user_agent'),
    /** Quando o código do app autenticador foi conferido nesta sessão. */
    doisFatoresEm: ts('dois_fatores_em'),
    criadoEm: criadoEm(),
  },
  (t) => [uniqueIndex('sessoes_token_hash_uq').on(t.tokenHash), index('sessoes_usuario_idx').on(t.usuarioId)],
);

export const materias = pgTable(
  'materias',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slug: text('slug').notNull(),
    /** Igual ao Blogger: /AAAA/MM/slug.html */
    urlPath: text('url_path').notNull(),
    bloggerId: text('blogger_id'),
    bloggerUrl: text('blogger_url'),
    titulo: text('titulo').notNull(),
    resumo: text('resumo').notNull().default(''),
    corpoHtml: text('corpo_html').notNull().default(''),
    capaUrl: text('capa_url'),
    cidadeId: integer('cidade_id').references(() => cidades.id, { onDelete: 'set null' }),
    editoriaId: integer('editoria_id')
      .notNull()
      .references(() => editorias.id),
    tags: text('tags')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    plantao: boolean('plantao').notNull().default(false),
    patrocinada: boolean('patrocinada').notNull().default(false),
    status: statusMateria('status').notNull().default('rascunho'),
    publicadaEm: ts('publicada_em'),
    atualizadaEm: ts('atualizada_em').notNull().defaultNow(),
    autorId: uuid('autor_id').references(() => usuarios.id, { onDelete: 'set null' }),
    origem: origemMateria('origem').notNull().default('redacao'),
    /** Só nas notas de falecimento feitas no painel: os dados que geraram o texto. */
    falecimento: jsonb('falecimento').$type<DadosFalecimento>(),
    criadoEm: criadoEm(),
  },
  (t) => [
    uniqueIndex('materias_url_path_uq').on(t.urlPath),
    uniqueIndex('materias_blogger_id_uq').on(t.bloggerId),
    index('materias_publicadas_idx').on(t.status, t.publicadaEm.desc(), t.id.desc()),
    index('materias_cidade_idx').on(t.cidadeId, t.publicadaEm.desc()),
    index('materias_editoria_idx').on(t.editoriaId, t.publicadaEm.desc()),
    index('materias_tags_idx').using('gin', t.tags),
  ],
);

export const midias = pgTable(
  'midias',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    materiaId: uuid('materia_id').references(() => materias.id, { onDelete: 'cascade' }),
    tipo: tipoMidia('tipo').notNull().default('imagem'),
    /** Onde servimos o arquivo (VPS/CDN). */
    url: text('url').notNull(),
    /** URL de onde veio (ex.: blogger.googleusercontent.com), para a cópia em segundo plano. */
    origemUrl: text('origem_url'),
    legenda: text('legenda'),
    credito: text('credito'),
    largura: integer('largura'),
    altura: integer('altura'),
    ordem: integer('ordem').notNull().default(0),
    enviadoPor: uuid('enviado_por').references(() => usuarios.id, { onDelete: 'set null' }),
    criadoEm: criadoEm(),
  },
  (t) => [index('midias_materia_idx').on(t.materiaId), index('midias_origem_url_idx').on(t.origemUrl)],
);

export const tipoAnuncio = pgEnum('tipo_anuncio', ['comercial', 'institucional']);
export const statusCobranca = pgEnum('status_cobranca', ['pendente', 'paga', 'cancelada']);
export const metodoCobranca = pgEnum('metodo_cobranca', ['pix_manual', 'asaas']);

/** Quem compra o espaço: comércio, prefeitura, figura pública. */
export const anunciantes = pgTable('anunciantes', {
  id: serial('id').primaryKey(),
  nome: text('nome').notNull().unique(),
  contato: text('contato').notNull().default(''),
  /** Só dígitos, com DDI (ex.: 5542999999999). */
  whatsapp: varchar('whatsapp', { length: 20 }),
  /** CPF ou CNPJ, só dígitos (o Asaas exige para cobrar). */
  documento: varchar('documento', { length: 14 }),
  criadoEm: criadoEm(),
});

const textos = (nome: string) =>
  text(nome)
    .array()
    .notNull()
    .default(sql`'{}'::text[]`);

export const anuncios = pgTable('anuncios', {
  id: serial('id').primaryKey(),
  slug: varchar('slug', { length: 80 }).notNull().unique(),
  anuncianteId: integer('anunciante_id').references(() => anunciantes.id, { onDelete: 'restrict' }),
  /** Nome do anunciante como aparece no portal (cópia de anunciantes.nome). */
  anunciante: text('anunciante').notNull(),
  texto: text('texto').notNull(),
  imagemUrl: text('imagem_url').notNull(),
  largura: integer('largura').notNull(),
  altura: integer('altura').notNull(),
  link: text('link'),
  /** WhatsApp do anúncio (só dígitos, com DDI): o clique abre o wa.me. Tem prioridade sobre o link. */
  whatsapp: varchar('whatsapp', { length: 20 }),
  posicao: posicaoAnuncio('posicao').notNull(),
  tipo: tipoAnuncio('tipo').notNull().default('comercial'),
  /** Slugs das cidades e editorias onde aparece; vazio = todas. */
  cidades: textos('cidades'),
  editorias: textos('editorias'),
  /** Período de exibição; nulo = sem limite. */
  inicio: ts('inicio'),
  fim: ts('fim'),
  ordem: integer('ordem').notNull().default(0),
  ativo: boolean('ativo').notNull().default(true),
  criadoEm: criadoEm(),
});

/** Contagem por anúncio e dia (dia no fuso de Brasília). */
export const anuncioContagens = pgTable(
  'anuncio_contagens',
  {
    anuncioId: integer('anuncio_id')
      .notNull()
      .references(() => anuncios.id, { onDelete: 'cascade' }),
    dia: date('dia', { mode: 'string' }).notNull(),
    visualizacoes: integer('visualizacoes').notNull().default(0),
    cliques: integer('cliques').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.anuncioId, t.dia] })],
);

/** Período eleitoral: publicidade institucional não aparece nem pode ser ativada (datas inclusivas, Brasília). */
export const periodosEleitorais = pgTable('periodos_eleitorais', {
  id: serial('id').primaryKey(),
  nome: text('nome').notNull(),
  inicio: date('inicio', { mode: 'string' }).notNull(),
  fim: date('fim', { mode: 'string' }).notNull(),
});

/** Dados do recebedor do Pix manual (linha única, id = 1). Não é segredo: vai escrito no QR Code. */
export const configuracaoPix = pgTable('configuracao_pix', {
  id: integer('id').primaryKey().default(1),
  chave: text('chave').notNull(),
  nome: text('nome').notNull(),
  cidade: text('cidade').notNull(),
  atualizadoEm: ts('atualizado_em').notNull().defaultNow(),
});

/** Cobrança de um anúncio por um período. Paga = anúncio ativo no período. */
export const anuncioCobrancas = pgTable(
  'anuncio_cobrancas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    anuncioId: integer('anuncio_id')
      .notNull()
      .references(() => anuncios.id, { onDelete: 'restrict' }),
    metodo: metodoCobranca('metodo').notNull().default('pix_manual'),
    /** Identificador no Pix (até 25 letras e números). */
    txid: varchar('txid', { length: 25 }).notNull(),
    asaasPaymentId: text('asaas_payment_id'),
    valorCentavos: integer('valor_centavos').notNull(),
    inicio: ts('inicio').notNull(),
    fim: ts('fim').notNull(),
    status: statusCobranca('status').notNull().default('pendente'),
    pixCopiaECola: text('pix_copia_e_cola').notNull(),
    pagaEm: ts('paga_em'),
    observacao: text('observacao').notNull().default(''),
    criadoEm: criadoEm(),
  },
  (t) => [uniqueIndex('anuncio_cobrancas_asaas_uq').on(t.asaasPaymentId), index('anuncio_cobrancas_anuncio_idx').on(t.anuncioId)],
);

/** Eventos do webhook do Asaas já processados (idempotência pelo id do evento). */
export const asaasEventos = pgTable('asaas_eventos', {
  id: text('id').primaryKey(),
  evento: text('evento').notNull(),
  resultado: text('resultado'),
  recebidoEm: criadoEm(),
});
