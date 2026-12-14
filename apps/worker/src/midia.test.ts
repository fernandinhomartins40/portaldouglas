import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import sharp from 'sharp';
import { materias, midias } from '@pd/db';
import { criarBancoTeste, type BancoTeste } from '@pd/db/teste';
import { criarImportadorBlogger } from './importar-blogger.js';
import { criarCopiadorMidia } from './midia.js';

let banco: BancoTeste;
let dir: string;
beforeAll(async () => {
  [banco, dir] = await Promise.all([criarBancoTeste({ seed: true }), mkdtemp(join(tmpdir(), 'pd-midia-'))]);
});
afterAll(() => Promise.all([banco.fechar(), rm(dir, { recursive: true, force: true })]));

const G = 'https://blogger.googleusercontent.com/img/b/R29v';
const png = (largura: number, cor: string) =>
  sharp({ create: { width: largura, height: largura / 2, channels: 3, background: cor } }).png().toBuffer();

it('copia capa e imagens do corpo, gera versões da capa e a reimportação não volta a URL do Google', async () => {
  const capa = await png(1200, '#0d45c9');
  const outra = await png(300, '#c4001a');
  const imagens = new Map<string, Buffer>([
    [`${G}/capa/w1600/a.jpg`, capa],
    [`${G}/corpo/s400/b.png`, outra],
    [`${G}/repetida/s400/c.png`, outra], // mesmo conteúdo, outra URL: um arquivo só
  ]);
  let falhaRede = true;
  const baixadas: string[] = [];
  const fetchImagens = (async (url: string) => {
    baixadas.push(url);
    if (url.includes('/rede/') && falhaRede) throw new Error('ECONNRESET');
    const b = imagens.get(url) ?? (url.includes('/rede/') ? outra : undefined);
    return b ? new Response(b, { headers: { 'content-type': 'image/png' } }) : new Response('não achei', { status: 404 });
  }) as unknown as typeof fetch;

  const corpo = [
    `<p><img src="${G}/capa/s320/a.jpg"></p><p>Texto</p>`,
    `<img src="${G}/corpo/s400/b.png"><img src="${G}/repetida/s400/c.png">`,
    `<img src="${G}/sumiu/s400/d.png"><img src="${G}/rede/s400/e.png"><img src="https://outro.site/f.png">`,
  ].join('');
  const entry = [
    {
      id: { $t: 'tag:blogger.com,1999:blog-1.post-7' },
      published: { $t: '2026-11-05T10:00:00-03:00' },
      updated: { $t: '2026-11-05T10:00:00-03:00' },
      category: [{ term: 'Turvo' }],
      title: { $t: 'Com fotos' },
      content: { $t: corpo },
      link: [{ rel: 'alternate', href: 'https://www.portaldouglas.com.br/2026/11/com-fotos.html' }],
    },
  ];
  const fetchFeed = (async (url: string) =>
    new Response(JSON.stringify({ feed: { entry: new URL(url).searchParams.get('start-index') === '1' ? entry : [] } }))) as unknown as typeof fetch;
  const importar = criarImportadorBlogger({ fetch: fetchFeed, esperar: async () => {} });
  const enfileiradas: string[][] = [];
  const ctx = { db: banco.db, progresso: async () => {}, log: () => {}, enfileirarMidia: async (ids: string[]) => void enfileiradas.push(ids) };

  await importar({ modo: 'completo' }, ctx);
  const [m] = await banco.db.select().from(materias);
  expect(enfileiradas).toEqual([[m!.id]]); // matéria nova com imagem no Google vai para a fila

  const copiar = criarCopiadorMidia({ dir, fetch: fetchImagens, esperar: async () => {} });
  // Erro de rede: grava o que deu e lança para o BullMQ tentar de novo.
  await expect(copiar({ materiaId: m!.id }, ctx)).rejects.toThrow(/tento de novo/);
  falhaRede = false;
  expect(await copiar({ materiaId: m!.id }, ctx)).toEqual({ copiadas: 1, falhas: 1 });

  const [depois] = await banco.db.select().from(materias);
  expect(depois!.capaUrl).toMatch(/^\/midia\/2026\/11\/[0-9a-f]{32}\.png$/);
  expect(depois!.corpoHtml).not.toContain(`${G}/corpo/`);
  expect(depois!.corpoHtml).not.toContain(`${G}/rede/`);
  expect(depois!.corpoHtml).toContain(`${G}/sumiu/s400/d.png`); // 404: fica a original
  expect(depois!.corpoHtml).toContain('https://outro.site/f.png'); // fora do Google: não mexe

  const arquivos = (await readdir(join(dir, '2026', '11'))).sort();
  const hashCapa = depois!.capaUrl!.match(/([0-9a-f]{32})/)![1];
  expect(arquivos).toHaveLength(4); // capa + 800 + 400, e um arquivo só para b/c/e (mesmo conteúdo)
  expect(arquivos).toEqual(expect.arrayContaining([`${hashCapa}.png`, `${hashCapa}-800.webp`, `${hashCapa}-400.webp`]));
  expect((await sharp(await readFile(join(dir, '2026', '11', `${hashCapa}-400.webp`))).metadata()).width).toBe(400);
  const registradas = await banco.db.select().from(midias);
  expect(registradas).toHaveLength(4);
  expect(registradas.find((r) => r.origemUrl === `${G}/capa/w1600/a.jpg`)).toMatchObject({ url: depois!.capaUrl, largura: 1200, altura: 600 });

  // Nada de novo para baixar na segunda vez (só a que não existe é tentada de novo).
  baixadas.length = 0;
  expect(await copiar({ materiaId: m!.id }, ctx)).toEqual({ copiadas: 0, falhas: 1 });
  expect(baixadas).toEqual([`${G}/sumiu/s400/d.png`]);

  // Reimportação (regra mudou, data igual): continua com as URLs locais e não volta para a fila.
  await banco.db.update(materias).set({ resumo: 'antigo' });
  enfileiradas.length = 0;
  entry[0]!.content.$t = corpo.replace(`${G}/sumiu/s400/d.png`, `${G}/corpo/s400/b.png`);
  await importar({ modo: 'completo' }, ctx);
  const [reimportada] = await banco.db.select().from(materias);
  expect(reimportada!.resumo).toBe('Texto.');
  expect(reimportada!.capaUrl).toBe(depois!.capaUrl);
  expect(reimportada!.corpoHtml).not.toContain('googleusercontent');
  expect(enfileiradas).toEqual([]);
});
