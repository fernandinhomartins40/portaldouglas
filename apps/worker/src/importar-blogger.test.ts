import { afterAll, beforeAll, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { materias } from '@pd/db';
import { criarBancoTeste, type BancoTeste } from '@pd/db/teste';
import { criarImportadorBlogger } from './importar-blogger.js';

let banco: BancoTeste;
beforeAll(async () => {
  banco = await criarBancoTeste({ seed: true });
});
afterAll(() => banco.fechar());

const post = (n: number, titulo: string, updated: string) => ({
  id: { $t: `tag:blogger.com,1999:blog-1.post-${n}` },
  published: { $t: '2026-12-10T10:00:00-03:00' },
  updated: { $t: updated },
  category: [{ term: 'Plantão Policial' }, { term: 'Turvo' }],
  title: { $t: titulo },
  content: { $t: '<p>Texto</p>' },
  link: [{ rel: 'alternate', href: `https://www.portaldouglas.com.br/2026/12/post-${n}.html` }],
});

it('importa, não duplica, atualiza só o que mudou e não republica o que saiu do ar', async () => {
  let entry = [post(1, 'Primeira', '2026-12-10T10:00:00-03:00'), post(2, 'Segunda', '2026-12-10T10:00:00-03:00')];
  const urls: string[] = [];
  const falso = (async (url: string) => {
    urls.push(url);
    const primeira = new URL(url).searchParams.get('start-index') === '1';
    return new Response(JSON.stringify({ feed: { entry: primeira ? entry : [] } }));
  }) as unknown as typeof fetch;
  const importar = criarImportadorBlogger({ fetch: falso, esperar: async () => {} });
  const ctx = { db: banco.db, progresso: async () => {}, log: () => {} };

  // Banco vazio: mesmo pedindo incremental, traz tudo.
  expect(await importar({ modo: 'incremental' }, ctx)).toEqual({ lidos: 2, inseridos: 2, atualizados: 0, ignorados: 0 });
  expect(urls[0]).not.toContain('updated-min');

  await banco.db.update(materias).set({ status: 'rascunho' });
  entry = [post(1, 'Primeira corrigida', '2026-12-10T11:00:00-03:00'), entry[1]!];
  expect(await importar({ modo: 'incremental' }, ctx)).toEqual({ lidos: 2, inseridos: 0, atualizados: 1, ignorados: 1 });
  expect(urls.at(-1)).toContain('updated-min');

  const linhas = await banco.db.select().from(materias).orderBy(materias.slug);
  expect(linhas.map((l) => [l.slug, l.titulo, l.status])).toEqual([
    ['post-1', 'Primeira corrigida', 'rascunho'],
    ['post-2', 'Segunda', 'rascunho'],
  ]);
  expect(linhas[0]!.cidadeId).not.toBeNull(); // Turvo não está no seed; o importador cria.

  // Regra de importação mudou (resumo antigo no banco): regrava. Editada no portal (data mais nova): não mexe.
  await banco.db.update(materias).set({ resumo: 'antigo' }).where(eq(materias.slug, 'post-1'));
  await banco.db.update(materias).set({ resumo: 'editado', atualizadaEm: new Date() }).where(eq(materias.slug, 'post-2'));
  expect(await importar({ modo: 'completo' }, ctx)).toEqual({ lidos: 2, inseridos: 0, atualizados: 1, ignorados: 1, retirados: 0 });
  const depois = await banco.db.select().from(materias).orderBy(materias.slug);
  expect(depois.map((l) => l.resumo)).toEqual(['Texto.', 'editado']);
});

it('no modo completo tira do ar o que sumiu do Blogger, mas não se o feed vier pequeno demais', async () => {
  const b = await criarBancoTeste({ seed: true });
  try {
    let entry = Array.from({ length: 20 }, (_, i) => post(100 + i, `Post ${i}`, '2026-12-10T10:00:00-03:00'));
    const falso = (async (url: string) =>
      new Response(JSON.stringify({ feed: { entry: new URL(url).searchParams.get('start-index') === '1' ? entry : [] } }))) as unknown as typeof fetch;
    const importar = criarImportadorBlogger({ fetch: falso, esperar: async () => {} });
    const avisos: string[] = [];
    const ctx = { db: b.db, progresso: async () => {}, log: (m: string) => void avisos.push(m) };
    expect((await importar({ modo: 'completo' }, ctx)).retirados).toBe(0);
    const publicadas = () => b.db.$count(materias, eq(materias.status, 'publicada'));

    entry = entry.slice(0, 17); // 85%: parece feed quebrado, não mexe
    expect((await importar({ modo: 'completo' }, ctx)).retirados).toBe(0);
    expect(await publicadas()).toBe(20);
    expect(avisos.some((a) => a.includes('nada foi tirado do ar'))).toBe(true);

    entry = Array.from({ length: 18 }, (_, i) => post(100 + i, `Post ${i}`, '2026-12-10T10:00:00-03:00'));
    expect((await importar({ modo: 'completo' }, ctx)).retirados).toBe(2);
    expect(await publicadas()).toBe(18);
    const retirada = await b.db.select().from(materias).where(eq(materias.slug, 'post-119'));
    expect(retirada[0]!.status).toBe('rascunho'); // a linha continua

    // Incremental nunca tira nada do ar.
    entry = [];
    expect((await importar({ modo: 'incremental' }, ctx)).retirados).toBeUndefined();
    expect(await publicadas()).toBe(18);
  } finally {
    await b.fechar();
  }
});
