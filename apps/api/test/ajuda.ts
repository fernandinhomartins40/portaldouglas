/** Ajuda dos testes: banco novo no Postgres real + app + fábrica de matérias. */
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { schema, type BancoDados } from '@pd/db';
import { criarBancoTeste, type BancoTeste } from '@pd/db/teste';
import { criarApp, lerConfig } from '../src/app.js';

export async function preparar(config: Partial<ReturnType<typeof lerConfig>> = {}) {
  const banco: BancoTeste = await criarBancoTeste({ seed: true });
  const app: FastifyInstance = await criarApp({ db: banco.db, config: { ...lerConfig({ NODE_ENV: 'test' }), ...config } });
  return { banco, app, db: banco.db, fechar: async () => (await app.close(), await banco.fechar()) };
}

const H = 60 * 60_000;
export const horasAtras = (h: number) => new Date(Date.now() - h * H);

let n = 0;
export async function criarMateria(
  db: BancoDados,
  m: Partial<typeof schema.materias.$inferInsert> & { cidade?: string | null; editoria?: string } = {},
) {
  const { cidade = 'palmital', editoria = 'geral', ...resto } = m;
  const [ed] = await db.select().from(schema.editorias).where(eq(schema.editorias.slug, editoria));
  const [ci] = cidade ? await db.select().from(schema.cidades).where(eq(schema.cidades.slug, cidade)) : [];
  const publicadaEm = resto.publicadaEm === undefined ? horasAtras(1) : resto.publicadaEm;
  const slug = resto.slug ?? `materia-${++n}`;
  const d = publicadaEm ?? new Date();
  const [linha] = await db
    .insert(schema.materias)
    .values({
      slug,
      urlPath: `/${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${slug}.html`,
      titulo: `Título ${slug}`,
      resumo: `Resumo ${slug}`,
      corpoHtml: `<p>${slug}</p>`,
      editoriaId: ed!.id,
      cidadeId: ci?.id ?? null,
      status: 'publicada',
      origem: 'blogger',
      ...resto,
      publicadaEm,
    })
    .returning();
  return linha!;
}
