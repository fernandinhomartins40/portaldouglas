/** Liga o leitor do Blogger (@pd/blogger) à tabela `materias`. */
import { eq, max, sql } from 'drizzle-orm';
import { importarNovos, importarTudo, tabelaPadrao, type OpcoesImportacao, type PostImportado } from '@pd/blogger';
import { cidades, editorias, materias, type BancoDados } from '@pd/db';
import type { ProcessadorImportarBlogger } from './filas.js';

/** Relê um pouco do que já veio: o feed do Blogger às vezes demora a mostrar um post. */
const FOLGA_MS = 60 * 60 * 1000;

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
    const resumo = { lidos: 0, inseridos: 0, atualizados: 0, ignorados: 0 };

    const destino = {
      async salvar(posts: PostImportado[]) {
        const linhas = unicos(posts).map((p) => {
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
            // Só quando o post mudou no Blogger; assim uma edição feita no portal não é desfeita à toa.
            setWhere: sql`${materias.atualizadaEm} < excluded.atualizada_em`,
          })
          .returning({ novo: sql<boolean>`(xmax = 0)` });
        const inseridos = gravadas.filter((g) => g.novo).length;
        resumo.lidos += posts.length;
        resumo.inseridos += inseridos;
        resumo.atualizados += gravadas.length - inseridos;
        resumo.ignorados += posts.length - gravadas.length;
        ctx.log(`${resumo.lidos} lidos, ${resumo.inseridos} novos, ${resumo.atualizados} atualizados`);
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
    for (const f of r.falhas) ctx.log(`Post ${f.bloggerId} não importado: ${f.erro}`);
    resumo.lidos += r.falhas.length;
    resumo.ignorados += r.falhas.length;
    return resumo;
  };
}
