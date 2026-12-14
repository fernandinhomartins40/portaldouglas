/**
 * /api/redacao: o painel da redação (dono e editor, com o login em duas etapas feito).
 *
 * - GET  /materias?busca=&status=&cidade=&editoria=&pagina=   lista paginada (20 por página)
 * - GET  /materias/:id                                         uma matéria para editar
 * - POST /materias, PUT /materias/:id                          grava; `acao`: rascunho | publicar | agendar
 * - POST /materias/:id/despublicar                             tira do ar (volta a rascunho, a URL fica)
 * - POST /falecimentos, PUT /falecimentos/:id                  nota de falecimento a partir dos dados
 * - POST /midia                                                upload de imagem (corpo = o arquivo)
 *
 * Agendar = status "publicada" com data no futuro: a API pública já esconde até a hora chegar.
 * Toda gravação avança `atualizada_em`, então o espelho do Blogger não desfaz a edição.
 */
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { and, count, desc, eq, gt, ilike, inArray, lte, ne, sql, type SQL } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { sanitizar } from '@pd/blogger';
import { schema, type BancoDados, type DadosFalecimento } from '@pd/db';
import type { UsuarioSessao } from '@pd/shared';
import type { Config } from '../config.js';
import { ErroHttp, validar } from '../erros.js';
import { exigirPermissao } from './auth.js';
import { caminhoMateria, gerarSlug, statusExibido, textoFalecimento, type StatusExibido } from './redacao-texto.js';

const { materias, cidades, editorias, midias } = schema;
export const POR_PAGINA = 20;
const LIMITE_UPLOAD = 15 * 1024 * 1024;

const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80);
const dataIso = z.string().datetime({ offset: true, message: 'Data inválida.' });
/** Arquivo nosso (/midia/...) ou endereço https (capas importadas do Blogger). */
const urlImagem = z.string().max(1000).regex(/^(\/midia\/|https:\/\/)/, 'Imagem inválida.');
const textoOpcional = (max: number) =>
  z.string().trim().max(max).nullable().default(null).transform((v) => v || null);

const Publicacao = {
  acao: z.enum(['rascunho', 'publicar', 'agendar']),
  publicarEm: dataIso.nullable().default(null),
};
const exigirDataNoAgendar = (v: { acao: string; publicarEm: string | null }, ctx: z.RefinementCtx) => {
  if (v.acao === 'agendar' && (!v.publicarEm || Date.parse(v.publicarEm) <= Date.now()))
    ctx.addIssue({ code: 'custom', path: ['publicarEm'], message: 'Escolha uma data e hora no futuro.' });
};

export const CorpoMateria = z
  .object({
    titulo: z.string().trim().min(5, 'Escreva um título.').max(200, 'Título muito longo.'),
    resumo: z.string().trim().max(400, 'Resumo muito longo.').default(''),
    corpoHtml: z.string().max(500_000),
    capaUrl: urlImagem.nullable().default(null),
    cidadeSlug: slug.nullable().default(null),
    editoriaSlug: slug,
    tags: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
    plantao: z.boolean().default(false),
    patrocinada: z.boolean().default(false),
    ...Publicacao,
  })
  .superRefine(exigirDataNoAgendar);
type CorpoMateria = z.infer<typeof CorpoMateria>;

export const DadosFalecimentoZ = z.object({
  nome: z.string().trim().min(3, 'Escreva o nome.').max(120),
  idade: z.number().int().min(0).max(130).nullable().default(null),
  cidadeSlug: slug.nullable().default(null),
  velorioEm: dataIso.nullable().default(null),
  velorioLocal: textoOpcional(200),
  sepultamentoEm: dataIso.nullable().default(null),
  sepultamentoLocal: textoOpcional(200),
  fotoUrl: urlImagem.nullable().default(null),
}) satisfies z.ZodType<DadosFalecimento, z.ZodTypeDef, unknown>;
const CorpoFalecimento = z.object({ falecimento: DadosFalecimentoZ, ...Publicacao }).superRefine(exigirDataNoAgendar);

const ConsultaLista = z.object({
  busca: z.string().trim().max(100).optional(),
  status: z.enum(['rascunho', 'agendada', 'publicada']).optional(),
  cidade: slug.optional(),
  editoria: slug.optional(),
  pagina: z.coerce.number().int().min(1).max(10_000).default(1),
});
const ParamsId = z.object({ id: z.string().uuid('Matéria não encontrada.') });

export interface ItemLista {
  id: string;
  titulo: string;
  url: string;
  status: StatusExibido;
  capaUrl: string | null;
  cidade: string | null;
  editoria: string;
  plantao: boolean;
  patrocinada: boolean;
  falecimento: boolean;
  publicadaEm: string | null;
  atualizadaEm: string;
}
export interface MateriaRedacao {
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
  status: StatusExibido;
  publicadaEm: string | null;
  atualizadaEm: string;
  origem: string;
  falecimento: DadosFalecimento | null;
}

const MIME: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
/** Pelo conteúdo, não pelo nome: JPEG, PNG ou WebP. */
export function extensaoDaImagem(b: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

export function rotasRedacao(app: FastifyInstance, db: BancoDados, config: Config): void {
  // O painel manda a imagem crua (Content-Type image/*), sem multipart.
  app.addContentTypeParser(/^image\//, { parseAs: 'buffer', bodyLimit: LIMITE_UPLOAD }, (_req, corpo, pronto) => pronto(null, corpo));

  async function idPorSlug(tabela: typeof cidades | typeof editorias, valor: string, campo: string, nome: string): Promise<number> {
    const [l] = await db.select({ id: tabela.id }).from(tabela).where(eq(tabela.slug, valor));
    if (!l) throw new ErroHttp('validacao', `${nome} não encontrada.`, { [campo]: `${nome} não encontrada.` });
    return l.id;
  }

  async function carregar(id: string): Promise<MateriaRedacao> {
    const [l] = await db
      .select({ m: materias, cidadeSlug: cidades.slug, editoriaSlug: editorias.slug })
      .from(materias)
      .innerJoin(editorias, eq(editorias.id, materias.editoriaId))
      .leftJoin(cidades, eq(cidades.id, materias.cidadeId))
      .where(eq(materias.id, id));
    if (!l) throw new ErroHttp('nao_encontrado', 'Matéria não encontrada.');
    const { m } = l;
    return {
      id: m.id,
      titulo: m.titulo,
      resumo: m.resumo,
      corpoHtml: m.corpoHtml,
      capaUrl: m.capaUrl,
      cidadeSlug: l.cidadeSlug,
      editoriaSlug: l.editoriaSlug,
      tags: m.tags,
      plantao: m.plantao,
      patrocinada: m.patrocinada,
      url: m.urlPath,
      status: statusExibido(m.status, m.publicadaEm, new Date()),
      publicadaEm: m.publicadaEm?.toISOString() ?? null,
      atualizadaEm: m.atualizadaEm.toISOString(),
      origem: m.origem,
      falecimento: m.falecimento,
    };
  }

  /** Primeiro /AAAA/MM/slug.html livre (slug-2, slug-3... se já existir). */
  async function caminhoLivre(base: string, data: Date, ignorar?: string): Promise<{ slug: string; urlPath: string }> {
    for (let i = 1; ; i++) {
      const s = i === 1 ? base : `${base}-${i}`;
      const urlPath = caminhoMateria(data, s);
      const [x] = await db
        .select({ id: materias.id })
        .from(materias)
        .where(and(eq(materias.urlPath, urlPath), ignorar ? ne(materias.id, ignorar) : undefined))
        .limit(1);
      if (!x) return { slug: s, urlPath };
    }
  }

  async function gravar(u: UsuarioSessao, d: CorpoMateria, id: string | null, falecimento: DadosFalecimento | null): Promise<MateriaRedacao> {
    const agora = new Date();
    const [atual] = id ? await db.select().from(materias).where(eq(materias.id, id)) : [];
    if (id && !atual) throw new ErroHttp('nao_encontrado', 'Matéria não encontrada.');
    const editoriaId = await idPorSlug(editorias, d.editoriaSlug, 'editoriaSlug', 'Editoria');
    const cidadeId = d.cidadeSlug ? await idPorSlug(cidades, d.cidadeSlug, 'cidadeSlug', 'Cidade') : null;

    // Já saiu para o leitor alguma vez: mantém a URL (links compartilhados) e a data original.
    const jaSaiu = !!atual?.publicadaEm && atual.publicadaEm <= agora;
    const publicadaEm =
      d.acao === 'agendar' ? new Date(d.publicarEm!) : d.acao === 'publicar' ? (jaSaiu ? atual!.publicadaEm : agora) : (atual?.publicadaEm ?? null);
    const endereco = jaSaiu
      ? { slug: atual!.slug, urlPath: atual!.urlPath }
      : await caminhoLivre(gerarSlug(d.titulo), publicadaEm ?? agora, atual?.id);

    const valores = {
      ...endereco,
      titulo: d.titulo,
      resumo: d.resumo,
      corpoHtml: sanitizar(d.corpoHtml),
      capaUrl: d.capaUrl,
      cidadeId,
      editoriaId,
      tags: [...new Set(d.tags)],
      plantao: d.plantao,
      patrocinada: d.patrocinada,
      status: d.acao === 'rascunho' ? ('rascunho' as const) : ('publicada' as const),
      publicadaEm,
      atualizadaEm: agora,
      falecimento,
    };
    const [linha] = atual
      ? await db.update(materias).set(valores).where(eq(materias.id, atual.id)).returning({ id: materias.id })
      : await db.insert(materias).values({ ...valores, origem: 'redacao', autorId: u.id }).returning({ id: materias.id });
    return carregar(linha!.id);
  }

  const acesso = (acao: string) => (acao === 'rascunho' ? 'materias:editar' : 'materias:publicar');

  app.get('/api/redacao/materias', async (req) => {
    await exigirPermissao(req, db, 'materias:editar');
    const q = validar(ConsultaLista, req.query);
    const agora = new Date();
    const filtros: (SQL | undefined)[] = [
      q.busca ? ilike(materias.titulo, `%${q.busca.replace(/[\\%_]/g, '\\$&')}%`) : undefined,
      q.cidade ? eq(cidades.slug, q.cidade) : undefined,
      q.editoria ? eq(editorias.slug, q.editoria) : undefined,
      q.status === 'rascunho' ? inArray(materias.status, ['rascunho', 'revisao']) : undefined,
      q.status === 'publicada' ? and(eq(materias.status, 'publicada'), lte(materias.publicadaEm, agora)) : undefined,
      q.status === 'agendada' ? and(inArray(materias.status, ['publicada', 'agendada']), gt(materias.publicadaEm, agora)) : undefined,
    ];
    const [linhas, [total]] = await Promise.all([
      db
        .select({ m: materias, cidade: cidades.nome, editoria: editorias.nome })
        .from(materias)
        .innerJoin(editorias, eq(editorias.id, materias.editoriaId))
        .leftJoin(cidades, eq(cidades.id, materias.cidadeId))
        .where(and(...filtros))
        .orderBy(desc(sql`coalesce(${materias.publicadaEm}, ${materias.criadoEm})`), desc(materias.id))
        .limit(POR_PAGINA)
        .offset((q.pagina - 1) * POR_PAGINA),
      db
        .select({ n: count() })
        .from(materias)
        .innerJoin(editorias, eq(editorias.id, materias.editoriaId))
        .leftJoin(cidades, eq(cidades.id, materias.cidadeId))
        .where(and(...filtros)),
    ]);
    const itens: ItemLista[] = linhas.map(({ m, cidade, editoria }) => ({
      id: m.id,
      titulo: m.titulo,
      url: m.urlPath,
      status: statusExibido(m.status, m.publicadaEm, agora),
      capaUrl: m.capaUrl,
      cidade,
      editoria,
      plantao: m.plantao,
      patrocinada: m.patrocinada,
      falecimento: !!m.falecimento,
      publicadaEm: m.publicadaEm?.toISOString() ?? null,
      atualizadaEm: m.atualizadaEm.toISOString(),
    }));
    return { itens, total: total?.n ?? 0, pagina: q.pagina, porPagina: POR_PAGINA };
  });

  app.get('/api/redacao/materias/:id', async (req) => {
    await exigirPermissao(req, db, 'materias:editar');
    return carregar(validar(ParamsId, req.params).id);
  });

  app.post('/api/redacao/materias', async (req, reply) => {
    const d = validar(CorpoMateria, req.body);
    const u = await exigirPermissao(req, db, acesso(d.acao));
    return reply.status(201).send(await gravar(u, d, null, null));
  });

  app.put('/api/redacao/materias/:id', async (req) => {
    const { id } = validar(ParamsId, req.params);
    const d = validar(CorpoMateria, req.body);
    const u = await exigirPermissao(req, db, acesso(d.acao));
    const [atual] = await db.select({ falecimento: materias.falecimento }).from(materias).where(eq(materias.id, id));
    return gravar(u, d, id, atual?.falecimento ?? null);
  });

  app.post('/api/redacao/materias/:id/despublicar', async (req) => {
    await exigirPermissao(req, db, 'materias:publicar');
    const { id } = validar(ParamsId, req.params);
    const r = await db.update(materias).set({ status: 'rascunho', atualizadaEm: new Date() }).where(eq(materias.id, id)).returning({ id: materias.id });
    if (!r.length) throw new ErroHttp('nao_encontrado', 'Matéria não encontrada.');
    return carregar(id);
  });

  async function gravarFalecimento(req: { body: unknown }, u: UsuarioSessao, id: string | null) {
    const { falecimento: f, acao, publicarEm } = validar(CorpoFalecimento, req.body);
    let cidadeNome: string | null = null;
    if (f.cidadeSlug) {
      const [c] = await db.select({ nome: cidades.nome }).from(cidades).where(eq(cidades.slug, f.cidadeSlug));
      if (!c) throw new ErroHttp('validacao', 'Cidade não encontrada.', { 'falecimento.cidadeSlug': 'Cidade não encontrada.' });
      cidadeNome = c.nome;
    }
    const texto = textoFalecimento(f, cidadeNome);
    const corpo: CorpoMateria = {
      ...texto,
      capaUrl: f.fotoUrl,
      cidadeSlug: f.cidadeSlug,
      editoriaSlug: 'falecimentos',
      tags: ['falecimento'],
      plantao: false,
      patrocinada: false,
      acao,
      publicarEm,
    };
    return gravar(u, corpo, id, f);
  }

  app.post('/api/redacao/falecimentos', async (req, reply) => {
    const u = await exigirPermissao(req, db, 'materias:publicar');
    return reply.status(201).send(await gravarFalecimento(req, u, null));
  });

  app.put('/api/redacao/falecimentos/:id', async (req) => {
    const u = await exigirPermissao(req, db, 'materias:publicar');
    return gravarFalecimento(req, u, validar(ParamsId, req.params).id);
  });

  app.post('/api/redacao/midia', { bodyLimit: LIMITE_UPLOAD }, async (req, reply) => {
    const u = await exigirPermissao(req, db, 'materias:editar');
    const arquivo = req.body;
    const ext = Buffer.isBuffer(arquivo) ? extensaoDaImagem(arquivo) : null;
    if (!ext || !Buffer.isBuffer(arquivo)) throw new ErroHttp('validacao', 'Envie uma foto em JPEG, PNG ou WebP.', { arquivo: 'Formato não aceito.' });
    const [ano, mes] = caminhoMateria(new Date(), 'x').split('/').slice(1, 3) as [string, string];
    const nome = `${createHash('sha256').update(arquivo).digest('hex').slice(0, 32)}.${ext}`;
    const pasta = join(config.midiaDir, ano, mes);
    await mkdir(pasta, { recursive: true });
    await writeFile(join(pasta, nome), arquivo);
    const url = `/midia/${ano}/${mes}/${nome}`;
    await db.insert(midias).values({ url, tipo: 'imagem', enviadoPor: u.id });
    return reply.status(201).send({ url });
  });

  // Em produção o nginx serve /midia/ direto da pasta; aqui é só para o painel em desenvolvimento.
  if (config.ambiente !== 'production') {
    app.get('/midia/:ano/:mes/:arquivo', async (req, reply) => {
      const p = req.params as Record<string, string>;
      const m = /^[0-9a-f]{16,64}\.(jpg|png|webp)$/.exec(p.arquivo ?? '');
      if (!/^\d{4}$/.test(p.ano ?? '') || !/^\d{2}$/.test(p.mes ?? '') || !m) throw new ErroHttp('nao_encontrado');
      const caminho = resolve(config.midiaDir, p.ano!, p.mes!, p.arquivo!);
      return reply.type(MIME[m[1]!]!).send(createReadStream(caminho));
    });
  }
}
