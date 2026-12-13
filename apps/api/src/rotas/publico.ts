/** Contrato público (docs/AGENTES.md): home, matéria, lista com cursor, cidades, editorias. */
import { and, arrayContains, asc, desc, eq, gte, inArray, isNotNull, lte, ne, sql, type SQL } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { schema, type BancoDados } from '@pd/db';
import {
  ConsultaHome,
  ConsultaMaterias,
  ParamsMateria,
  type Anuncio,
  type Cidade,
  type Home,
  type ListaMaterias,
  type Materia,
  type MateriaResumo,
} from '@pd/shared';
import { ErroHttp, validar } from '../erros.js';

const { anuncios, materias, cidades, editorias, usuarios } = schema;

const HORA = 60 * 60_000;
export const JANELA_PLANTAO_MS = 6 * HORA;
export const JANELA_LINHA_DO_DIA_MS = 36 * HORA;
const MAX_LINHA_DO_DIA = 100;
const DESTAQUES = 4;
/** Sobra para o portal tirar as que já estão na manchete e nos destaques. */
const POR_CIDADE = 9;
const FALECIMENTOS = 6;
/** Blogger não tem autor real: todo post sai como "Palmital". */
const AUTOR_PADRAO = 'Redação Portal Douglas';

const colunasResumo = {
  id: materias.id,
  url: materias.urlPath,
  titulo: materias.titulo,
  resumo: materias.resumo,
  capaUrl: materias.capaUrl,
  cidade: { slug: cidades.slug, nome: cidades.nome },
  editoria: { slug: editorias.slug, nome: editorias.nome },
  plantao: materias.plantao,
  patrocinada: materias.patrocinada,
  publicadaEm: materias.publicadaEm,
};
const colunasCompletas = {
  ...colunasResumo,
  corpoHtml: materias.corpoHtml,
  tags: materias.tags,
  autorNome: usuarios.nome,
  atualizadaEm: materias.atualizadaEm,
  origem: materias.origem,
};

type LinhaResumo = {
  id: string; url: string; titulo: string; resumo: string; capaUrl: string | null;
  cidade: { slug: string; nome: string } | null; editoria: { slug: string; nome: string };
  plantao: boolean; patrocinada: boolean; publicadaEm: Date | null;
};
type LinhaCompleta = LinhaResumo & {
  corpoHtml: string; tags: string[]; autorNome: string | null; atualizadaEm: Date; origem: Materia['origem'];
};

const paraResumo = (l: LinhaResumo): MateriaResumo => ({
  id: l.id,
  url: l.url,
  titulo: l.titulo,
  resumo: l.resumo,
  capaUrl: l.capaUrl,
  cidade: l.cidade,
  editoria: l.editoria,
  plantao: l.plantao,
  patrocinada: l.patrocinada,
  publicadaEm: l.publicadaEm!.toISOString(),
});
const paraMateria = (l: LinhaCompleta): Materia => ({
  ...paraResumo(l),
  corpoHtml: l.corpoHtml,
  tags: l.tags,
  autor: { nome: l.autorNome ?? AUTOR_PADRAO },
  atualizadaEm: l.atualizadaEm.toISOString(),
  origem: l.origem,
});

function buscarResumos(db: BancoDados) {
  return db
    .select(colunasResumo)
    .from(materias)
    .innerJoin(editorias, eq(editorias.id, materias.editoriaId))
    .leftJoin(cidades, eq(cidades.id, materias.cidadeId))
    .$dynamic();
}
function buscarCompletas(db: BancoDados) {
  return db
    .select(colunasCompletas)
    .from(materias)
    .innerJoin(editorias, eq(editorias.id, materias.editoriaId))
    .leftJoin(cidades, eq(cidades.id, materias.cidadeId))
    .leftJoin(usuarios, eq(usuarios.id, materias.autorId))
    .$dynamic();
}

/** Só o que o leitor pode ver: publicada e com data já passada (agendada não vaza). */
const publicadas = (agora: Date, ...extra: (SQL | undefined)[]) =>
  and(eq(materias.status, 'publicada'), lte(materias.publicadaEm, agora), ...extra);
const maisNovas = [desc(materias.publicadaEm), desc(materias.id)];

export async function montarHome(db: BancoDados, agora: Date, cidadeSlug?: string): Promise<Home> {
  let doCidade: SQL | undefined;
  if (cidadeSlug) {
    const [c] = await db.select({ id: cidades.id }).from(cidades).where(eq(cidades.slug, cidadeSlug));
    if (!c) throw new ErroHttp('nao_encontrado', 'Cidade não encontrada.');
    doCidade = eq(materias.cidadeId, c.id);
  }
  const desde = (ms: number) => gte(materias.publicadaEm, new Date(agora.getTime() - ms));

  const [plantao] = await buscarCompletas(db)
    .where(publicadas(agora, doCidade, eq(materias.plantao, true), desde(JANELA_PLANTAO_MS)))
    .orderBy(...maisNovas)
    .limit(1);

  const [topo, linhaDoDia, falecimentos, porCidade] = await Promise.all([
    buscarCompletas(db)
      .where(
        publicadas(
          agora,
          doCidade,
          eq(materias.patrocinada, false),
          ne(editorias.slug, 'falecimentos'),
          plantao ? ne(materias.id, plantao.id) : undefined,
        ),
      )
      .orderBy(...maisNovas)
      .limit(1 + DESTAQUES),
    buscarResumos(db).where(publicadas(agora, doCidade, desde(JANELA_LINHA_DO_DIA_MS))).orderBy(...maisNovas).limit(MAX_LINHA_DO_DIA),
    buscarResumos(db).where(publicadas(agora, doCidade, eq(editorias.slug, 'falecimentos'))).orderBy(...maisNovas).limit(FALECIMENTOS),
    montarPorCidade(db, agora, doCidade),
  ]);

  return {
    plantao: plantao ? paraMateria(plantao) : null,
    manchete: topo[0] ? paraMateria(topo[0]) : null,
    destaques: topo.slice(1).map(paraMateria),
    linhaDoDia: linhaDoDia.map(paraResumo),
    porCidade,
    falecimentos: falecimentos.map(paraResumo),
  };
}

/** As N notícias mais novas de cada cidade (sem publicidade nem falecimentos); cidades ordenadas pela matéria mais recente. */
async function montarPorCidade(db: BancoDados, agora: Date, doCidade?: SQL): Promise<Home['porCidade']> {
  const ranking = db
    .select({
      id: materias.id,
      posicao: sql<number>`row_number() over (partition by ${materias.cidadeId} order by ${materias.publicadaEm} desc, ${materias.id} desc)`.as('posicao'),
    })
    .from(materias)
    .innerJoin(editorias, eq(editorias.id, materias.editoriaId))
    .where(publicadas(agora, doCidade, isNotNull(materias.cidadeId), eq(materias.patrocinada, false), ne(editorias.slug, 'falecimentos')))
    .as('ranking');
  const linhas = await db
    .select({ ...colunasResumo, uf: cidades.uf })
    .from(materias)
    .innerJoin(editorias, eq(editorias.id, materias.editoriaId))
    .innerJoin(cidades, eq(cidades.id, materias.cidadeId))
    .where(inArray(materias.id, db.select({ id: ranking.id }).from(ranking).where(lte(ranking.posicao, POR_CIDADE))))
    .orderBy(...maisNovas);
  const grupos = new Map<string, { cidade: Cidade; materias: MateriaResumo[] }>();
  for (const l of linhas) {
    const c = l.cidade!;
    let g = grupos.get(c.slug);
    if (!g) grupos.set(c.slug, (g = { cidade: { slug: c.slug, nome: c.nome, uf: l.uf }, materias: [] }));
    g.materias.push(paraResumo(l));
  }
  return [...grupos.values()];
}

/** Cursor opaco: base64url de [publicadaEm ISO, id] da última matéria da página. */
export const codificarCursor = (m: MateriaResumo) => Buffer.from(JSON.stringify([m.publicadaEm, m.id])).toString('base64url');
function decodificarCursor(cursor: string): [string, string] {
  try {
    const v = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as unknown;
    if (
      Array.isArray(v) && v.length === 2 &&
      typeof v[0] === 'string' && !Number.isNaN(Date.parse(v[0])) &&
      typeof v[1] === 'string' && /^[0-9a-f-]{36}$/i.test(v[1])
    )
      return [v[0], v[1]];
  } catch {
    // cai no erro abaixo
  }
  throw new ErroHttp('validacao', 'Cursor inválido.', { cursor: 'Cursor inválido.' });
}

export async function listarMaterias(db: BancoDados, agora: Date, q: ConsultaMaterias): Promise<ListaMaterias> {
  const depoisDe = q.cursor ? decodificarCursor(q.cursor) : null;
  const linhas = await buscarResumos(db)
    .where(
      publicadas(
        agora,
        q.cidade ? eq(cidades.slug, q.cidade) : undefined,
        q.editoria ? eq(editorias.slug, q.editoria) : undefined,
        q.tag ? arrayContains(materias.tags, [q.tag]) : undefined,
        depoisDe ? sql`(${materias.publicadaEm}, ${materias.id}) < (${depoisDe[0]}::timestamptz, ${depoisDe[1]}::uuid)` : undefined,
      ),
    )
    .orderBy(...maisNovas)
    .limit(q.limite + 1);
  const itens = linhas.slice(0, q.limite).map(paraResumo);
  const ultimo = itens.at(-1);
  return { itens, proximo: linhas.length > q.limite && ultimo ? codificarCursor(ultimo) : null };
}

export function rotasPublicas(app: FastifyInstance, db: BancoDados): void {
  app.get('/api/public/home', async (req) => {
    const { cidade } = validar(ConsultaHome, req.query);
    return montarHome(db, new Date(), cidade);
  });

  app.get('/api/public/materias', async (req) => listarMaterias(db, new Date(), validar(ConsultaMaterias, req.query)));

  app.get('/api/public/materias/:ano/:mes/:slug', async (req) => {
    const p = validar(ParamsMateria, req.params);
    const urlPath = `/${p.ano}/${p.mes}/${p.slug.replace(/\.html$/, '')}.html`;
    const [m] = await buscarCompletas(db).where(publicadas(new Date(), eq(materias.urlPath, urlPath))).limit(1);
    if (!m) throw new ErroHttp('nao_encontrado', 'Matéria não encontrada.');
    return paraMateria(m);
  });

  // Ordem de cadastro: Palmital e vizinhas primeiro, como no seed.
  app.get('/api/public/cidades', async (): Promise<Cidade[]> =>
    db.select({ slug: cidades.slug, nome: cidades.nome, uf: cidades.uf }).from(cidades).orderBy(asc(cidades.id)),
  );

  app.get('/api/public/anuncios', async (): Promise<Anuncio[]> =>
    db
      .select({
        slug: anuncios.slug,
        anunciante: anuncios.anunciante,
        texto: anuncios.texto,
        imagemUrl: anuncios.imagemUrl,
        largura: anuncios.largura,
        altura: anuncios.altura,
        link: anuncios.link,
        posicao: anuncios.posicao,
      })
      .from(anuncios)
      .where(eq(anuncios.ativo, true))
      .orderBy(asc(anuncios.ordem), asc(anuncios.id)),
  );

  app.get('/api/public/editorias', async () =>
    db.select({ slug: editorias.slug, nome: editorias.nome, ordem: editorias.ordem }).from(editorias).orderBy(asc(editorias.ordem)),
  );
}
