/**
 * Anúncios no portal: lista para exibir (período, segmentação, período eleitoral), contagem de
 * visualização (pixel) e de clique (redirecionamento). Sem cookie.
 */
import { and, asc, eq, gt, gte, isNull, lte, or, sql, type SQL } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { schema, type BancoDados } from '@pd/db';
import { validar } from '../erros.js';

const { anuncios, anuncioContagens, periodosEleitorais } = schema;

/** Dia (AAAA-MM-DD) no fuso de Brasília. */
export const diaBrasilia = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d);

/** Período eleitoral em curso hoje (datas inclusivas). */
export async function periodoEleitoralAtivo(db: BancoDados, agora: Date) {
  const hoje = diaBrasilia(agora);
  const [p] = await db
    .select()
    .from(periodosEleitorais)
    .where(and(lte(periodosEleitorais.inicio, hoje), gte(periodosEleitorais.fim, hoje)))
    .limit(1);
  return p ?? null;
}

/** Anúncio no ar agora: ativo, dentro do período e, no período eleitoral, só comercial. */
export async function noAr(db: BancoDados, agora: Date): Promise<SQL> {
  const eleitoral = await periodoEleitoralAtivo(db, agora);
  return and(
    eq(anuncios.ativo, true),
    or(isNull(anuncios.inicio), lte(anuncios.inicio, agora)),
    or(isNull(anuncios.fim), gt(anuncios.fim, agora)),
    eleitoral ? eq(anuncios.tipo, 'comercial') : undefined,
  )!;
}

/** Vazio = todas; senão a página precisa ser de uma das escolhidas. */
const alvo = (coluna: typeof anuncios.cidades, valor?: string) =>
  valor ? sql`(cardinality(${coluna}) = 0 or ${valor} = any(${coluna}))` : undefined;

const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80);
const ConsultaAnuncios = z.object({ cidade: slug.optional(), editoria: slug.optional() });

/** wa.me com mensagem pronta, ou o link cadastrado. */
export const destinoDoClique = (a: { whatsapp: string | null; link: string | null }) =>
  a.whatsapp ? `https://wa.me/${a.whatsapp}?text=${encodeURIComponent('Olá! Vi seu anúncio no Portal Douglas.')}` : a.link;

const ROBO = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|headless|lighthouse|curl|wget|python|axios|node-fetch|undici|go-http|java\//i;
export const ehRobo = (ua: string | undefined) => !ua || ua.length < 20 || ROBO.test(ua);

/**
 * Proteção contra repetição: o mesmo IP conta uma vez por anúncio e tipo a cada 10 min.
 * shortcut: memória de uma instância da API; com várias réplicas, cada uma conta a sua vez (passar para o Redis).
 */
export function criarFiltroRepeticao(janelaMs = 10 * 60_000, limite = 50_000) {
  const vistos = new Map<string, number>();
  return (chave: string, agora = Date.now()): boolean => {
    const ate = vistos.get(chave);
    if (ate && ate > agora) return false;
    if (vistos.size >= limite) for (const [k, v] of vistos) if (v <= agora || vistos.size >= limite) vistos.delete(k);
    vistos.set(chave, agora + janelaMs);
    return true;
  };
}

// GIF transparente de 1x1.
const PIXEL = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

export function rotasAnunciosPublicas(app: FastifyInstance, db: BancoDados): void {
  const primeiraVez = criarFiltroRepeticao();

  app.get('/api/public/anuncios', async (req) => {
    const q = validar(ConsultaAnuncios, req.query);
    const agora = new Date();
    return db
      .select({
        slug: anuncios.slug,
        anunciante: anuncios.anunciante,
        texto: anuncios.texto,
        imagemUrl: anuncios.imagemUrl,
        largura: anuncios.largura,
        altura: anuncios.altura,
        link: anuncios.link,
        whatsapp: anuncios.whatsapp,
        posicao: anuncios.posicao,
        cidades: anuncios.cidades,
        editorias: anuncios.editorias,
      })
      .from(anuncios)
      .where(and(await noAr(db, agora), alvo(anuncios.cidades, q.cidade), alvo(anuncios.editorias, q.editoria)))
      .orderBy(asc(anuncios.ordem), asc(anuncios.id));
  });

  async function contar(slugAnuncio: string, tipo: 'visualizacoes' | 'cliques', ip: string, ua: string | undefined) {
    const [a] = await db.select().from(anuncios).where(eq(anuncios.slug, slugAnuncio)).limit(1);
    if (!a) return null;
    if (!ehRobo(ua) && primeiraVez(`${tipo}|${ip}|${a.id}`)) {
      const coluna = anuncioContagens[tipo];
      await db
        .insert(anuncioContagens)
        .values({ anuncioId: a.id, dia: diaBrasilia(new Date()), [tipo]: 1 })
        .onConflictDoUpdate({ target: [anuncioContagens.anuncioId, anuncioContagens.dia], set: { [tipo]: sql`${coluna} + 1` } });
    }
    return a;
  }

  const Params = z.object({ slug });

  app.get('/api/public/anuncios/:slug/visto', async (req, reply) => {
    const { slug: s } = validar(Params, req.params);
    await contar(s, 'visualizacoes', req.ip, req.headers['user-agent']);
    // no-store: o nginx não guarda e o navegador pede de novo a cada página.
    return reply.header('cache-control', 'no-store, private').header('cross-origin-resource-policy', 'cross-origin').type('image/gif').send(PIXEL);
  });

  // shortcut: link tel: também passa por aqui (302 para tel: funciona nos celulares); se algum navegador barrar, usar <a ping>.
  app.get('/api/public/anuncios/:slug/clique', async (req, reply) => {
    const { slug: s } = validar(Params, req.params);
    const a = await contar(s, 'cliques', req.ip, req.headers['user-agent']);
    reply.header('cache-control', 'no-store, private').header('x-robots-tag', 'noindex');
    return reply.code(302).redirect((a && destinoDoClique(a)) || '/');
  });
}
