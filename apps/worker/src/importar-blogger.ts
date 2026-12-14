/** Liga o leitor do Blogger (@pd/blogger) à tabela `materias`. */
import { and, eq, max, sql } from 'drizzle-orm';
import { importarNovos, importarTudo, tabelaPadrao, type OpcoesImportacao, type PostImportado } from '@pd/blogger';
import { cidades, editorias, materias, type BancoDados } from '@pd/db';
import type { ProcessadorImportarBlogger, ResumoImportacao } from './filas.js';
import { aplicarMapa, EXTERNA, imagensDoCorpo, mapaCopiadas } from './midia.js';

/** Relê um pouco do que já veio: o feed do Blogger às vezes demora a mostrar um post. */
const FOLGA_MS = 60 * 60 * 1000;
/** Modo completo: se o feed trouxer menos que isto do que está publicado, não tira nada do ar (feed incompleto?). */
const MINIMO_FEED = 0.9;

const unicos = (posts: PostImportado[]) => [...new Map(posts.map((p) => [p.bloggerId, p])).values()];

async function idsPorSlug(db: BancoDados) {
  // O importador conhece mais cidades que o seed.
  await db
    .insert(cidades)
    .values(Object.entries(tabelaPadrao.cidades).map(([slug, c]) => ({ slug, nome: c.nome, uf: 'PR' })))
    .onConflictDoNothing();
  const [c, e] = await Promise.all([db.select().from(cidades), db.select().from(editorias)]);
  return {
    cidade: new Map(c.map((x) => [x.slug, x.id])),
    editoria: new Map(e.map((x) => [x.slug, x.id])),
  };
}

export function criarImportadorBlogger(opcoes: OpcoesImportacao = {}): ProcessadorImportarBlogger {
  return async (dados, ctx) => {
    const { db } = ctx;
    const ids = await idsPorSlug(db);
    const resumo: ResumoImportacao = { lidos: 0, inseridos: 0, atualizados: 0, ignorados: 0 };
    const vistos = new Set<string>();

    const destino = {
      async salvar(posts: PostImportado[]) {
        for (const p of posts) vistos.add(p.bloggerId);
        // Imagem já copiada para /midia/: grava a URL local, senão a reimportação desfaria a cópia.
        const mapa = await mapaCopiadas(db, posts.flatMap((p) => [...(p.capaUrl ? [p.capaUrl] : []), ...p.imagens]));
        const linhas = unicos(posts).map((original) => {
          const p = aplicarMapa(original, mapa);
          const editoriaId = ids.editoria.get(p.editoriaSlug);
          if (!editoriaId) throw new Error(`Editoria "${p.editoriaSlug}" não existe no banco: rode o seed.`);
          return {
            slug: p.urlPath.replace(/^.*\//, '').replace(/\.html$/, ''),
            urlPath: p.urlPath,
            bloggerId: p.bloggerId,
            bloggerUrl: p.bloggerUrl,
            titulo: p.titulo,
            resumo: p.resumo,
            corpoHtml: p.corpoHtml,
            capaUrl: p.capaUrl,
            cidadeId: p.cidadeSlug ? (ids.cidade.get(p.cidadeSlug) ?? null) : null,
            editoriaId,
            tags: p.tags,
            plantao: p.plantao,
            patrocinada: p.patrocinada,
            status: 'publicada' as const,
            publicadaEm: p.publicadaEm,
            atualizadaEm: p.atualizadaEm,
            origem: 'blogger' as const,
          };
        });
        const gravadas = await db
          .insert(materias)
          .values(linhas)
          .onConflictDoUpdate({
            target: materias.bloggerId,
            // Não mexe no status: matéria tirada do ar no portal não volta sozinha.
            set: {
              slug: sql`excluded.slug`,
              urlPath: sql`excluded.url_path`,
              bloggerUrl: sql`excluded.blogger_url`,
              titulo: sql`excluded.titulo`,
              resumo: sql`excluded.resumo`,
              corpoHtml: sql`excluded.corpo_html`,
              capaUrl: sql`excluded.capa_url`,
              cidadeId: sql`excluded.cidade_id`,
              editoriaId: sql`excluded.editoria_id`,
              tags: sql`excluded.tags`,
              plantao: sql`excluded.plantao`,
              patrocinada: sql`excluded.patrocinada`,
              publicadaEm: sql`excluded.publicada_em`,
              atualizadaEm: sql`excluded.atualizada_em`,
            },
            // Data igual = ninguém mexeu no portal (editar aqui avança atualizada_em): regrava se a regra de importação
            // mudou. Data mais nova aqui = edição do portal, que não é desfeita.
            setWhere: sql`${materias.atualizadaEm} <= excluded.atualizada_em and
              (${materias.atualizadaEm}, ${materias.titulo}, ${materias.resumo}, ${materias.corpoHtml}, ${materias.capaUrl}, ${materias.cidadeId}, ${materias.editoriaId})
              is distinct from (excluded.atualizada_em, excluded.titulo, excluded.resumo, excluded.corpo_html, excluded.capa_url, excluded.cidade_id, excluded.editoria_id)`,
          })
          .returning({ id: materias.id, capaUrl: materias.capaUrl, corpoHtml: materias.corpoHtml, novo: sql<boolean>`(xmax = 0)` });
        const inseridos = gravadas.filter((g) => g.novo).length;
        resumo.lidos += posts.length;
        resumo.inseridos += inseridos;
        resumo.atualizados += gravadas.length - inseridos;
        resumo.ignorados += posts.length - gravadas.length;
        ctx.log(`${resumo.lidos} lidos, ${resumo.inseridos} novos, ${resumo.atualizados} atualizados`);
        const copiar = gravadas
          .filter((g) => (g.capaUrl && EXTERNA.test(g.capaUrl)) || imagensDoCorpo(g.corpoHtml).some((u) => EXTERNA.test(u)))
          .map((g) => g.id);
        // A cópia é extra: se o Redis falhar aqui, o espelho segue e a matéria fica com a URL do Google.
        if (copiar.length && ctx.enfileirarMidia)
          await ctx.enfileirarMidia(copiar).catch((e: unknown) => ctx.log(`Cópia de mídia não enfileirada: ${String(e)}`));
      },
    };

    const [ultima] = await db
      .select({ em: max(materias.atualizadaEm) })
      .from(materias)
      .where(eq(materias.origem, 'blogger'));
    const desde = dados.desde ? new Date(dados.desde) : ultima?.em ? new Date(ultima.em.getTime() - FOLGA_MS) : null;
    const r =
      dados.modo === 'completo' || !desde
        ? await importarTudo(destino, opcoes)
        : await importarNovos(destino, desde, opcoes);
    for (const f of r.falhas) {
      ctx.log(`Post ${f.bloggerId} não importado: ${f.erro}`);
      const id = /post-(\d+)$/.exec(f.bloggerId)?.[1];
      if (id) vistos.add(id); // Veio no feed: não é para tirar do ar.
    }
    resumo.lidos += r.falhas.length;
    resumo.ignorados += r.falhas.length;
    if (dados.modo === 'completo') resumo.retirados = await retirarSumidas(db, vistos, ctx.log);
    return resumo;
  };
}

// bloggerId é só dígitos (normalizarPost): dá para montar o literal de array.
/** Matéria do Blogger que não veio no feed completo sai do ar (vira rascunho, a linha fica). */
async function retirarSumidas(db: BancoDados, vistos: Set<string>, log: (msg: string) => void): Promise<number> {
  const publicadas = and(eq(materias.origem, 'blogger'), eq(materias.status, 'publicada'));
  const total = await db.$count(materias, publicadas);
  if (vistos.size < total * MINIMO_FEED) {
    const aviso = `Feed completo trouxe ${vistos.size} posts e o portal tem ${total} publicados do Blogger: nada foi tirado do ar.`;
    log(aviso);
    console.warn(`[importar-blogger] ${aviso}`);
    return 0;
  }
  const retiradas = await db
    .update(materias)
    .set({ status: 'rascunho' })
    .where(and(publicadas, sql`not (${materias.bloggerId} = any(${`{${[...vistos].join(',')}}`}::text[]))`))
    .returning({ urlPath: materias.urlPath });
  for (const r of retiradas) log(`Sumiu do Blogger, saiu do ar: ${r.urlPath}`);
  return retiradas.length;
}
