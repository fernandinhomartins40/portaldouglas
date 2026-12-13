import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { destinoJsonl, importarNovos, importarTudo, lerFeed, type PostImportado } from '../src/index.js';
import { amostraResumo } from './amostra.js';

/** Simula o Blogger servindo a amostra paginada. */
function fetchFalso(entradas = amostraResumo, falhas: number[] = []) {
  const urls: string[] = [];
  const fn = vi.fn(async (url: string | URL | Request) => {
    const u = new URL(String(url));
    urls.push(u.toString());
    const status = falhas.shift();
    if (status) return new Response('erro', { status });
    const inicio = Number(u.searchParams.get('start-index'));
    const max = Number(u.searchParams.get('max-results'));
    let lista = entradas;
    const min = u.searchParams.get('updated-min');
    if (min) lista = lista.filter((e) => new Date(e.updated.$t) >= new Date(min));
    return Response.json({ feed: { entry: lista.slice(inicio - 1, inicio - 1 + max) } });
  });
  return { fn: fn as unknown as typeof fetch, urls };
}
const semEspera = async () => {};

describe('lerFeed', () => {
  it('pagina por start-index até acabar', async () => {
    const { fn, urls } = fetchFalso();
    let total = 0;
    for await (const pagina of lerFeed({ fetch: fn, esperar: semEspera, porPagina: 40 })) total += pagina.length;
    expect(total).toBe(150);
    expect(urls.map((u) => new URL(u).searchParams.get('start-index'))).toEqual(['1', '41', '81', '121', '151']);
    expect(urls[0]).toContain('https://www.portaldouglas.com.br/feeds/posts/default?alt=json&max-results=40');
  });

  it('respeita o limite', async () => {
    const { fn, urls } = fetchFalso();
    const ids: string[] = [];
    for await (const p of lerFeed({ fetch: fn, esperar: semEspera, porPagina: 40, limite: 50 })) ids.push(...p.map((e) => e.id.$t));
    expect(ids).toHaveLength(50);
    expect(urls).toHaveLength(2);
  });

  it('tenta de novo com espera progressiva em 503/429 e desiste em 404', async () => {
    const esperas: number[] = [];
    const esperar = async (ms: number) => void esperas.push(ms);
    const { fn } = fetchFalso(amostraResumo.slice(0, 3), [503, 429]);
    let total = 0;
    for await (const p of lerFeed({ fetch: fn, esperar, reqPorSegundo: 1000, esperaBaseMs: 100 })) total += p.length;
    expect(total).toBe(3);
    expect(esperas.filter((ms) => ms >= 100)).toEqual([100, 200]);

    const nf = fetchFalso(amostraResumo, [404]);
    await expect(lerFeed({ fetch: nf.fn, esperar: semEspera }).next()).rejects.toThrow(/HTTP 404/);
    const sempre = fetchFalso(amostraResumo, [500, 500, 500]);
    await expect(lerFeed({ fetch: sempre.fn, esperar: semEspera, tentativas: 3 }).next()).rejects.toThrow(/falhou 3 vezes/);
  });

  it('limita requisições por segundo', async () => {
    // Relógio parado: o resultado não depende da velocidade da máquina.
    vi.useFakeTimers({ toFake: ['Date'] });
    const esperas: number[] = [];
    const { fn } = fetchFalso();
    for await (const _ of lerFeed({ fetch: fn, esperar: async (ms) => void esperas.push(ms), porPagina: 50, reqPorSegundo: 1 })) { /* lê tudo */ }
    expect(esperas.length).toBeGreaterThanOrEqual(3);
    for (const ms of esperas) expect(ms).toBe(1000);
    vi.useRealTimers();
  });
});

describe('importarTudo / importarNovos', () => {
  it('salva páginas no destino e devolve o relatório', async () => {
    const salvos: PostImportado[] = [];
    const { fn } = fetchFalso();
    const r = await importarTudo({ salvar: async (p) => void salvos.push(...p) }, { fetch: fn, esperar: semEspera });
    expect(r.importados).toBe(150);
    expect(r.falhas).toEqual([]);
    expect(new Set(salvos.map((p) => p.bloggerId)).size).toBe(150);
  });

  it('modo incremental pede orderby=updated&updated-min e só traz os novos', async () => {
    const { fn, urls } = fetchFalso();
    const desde = new Date('2026-12-12T00:00:00-03:00');
    const salvos: PostImportado[] = [];
    await importarNovos({ salvar: async (p) => void salvos.push(...p) }, desde, { fetch: fn, esperar: semEspera });
    expect(urls[0]).toContain('orderby=updated');
    expect(urls[0]).toContain(`updated-min=${encodeURIComponent(desde.toISOString())}`);
    expect(salvos.length).toBeGreaterThan(0);
    expect(salvos.length).toBeLessThan(150);
    for (const p of salvos) expect(p.atualizadaEm.getTime()).toBeGreaterThanOrEqual(desde.getTime());
  });

  it('post quebrado vira falha sem parar a importação', async () => {
    const quebrado = { ...amostraResumo[0]!, id: { $t: 'lixo' } };
    const { fn } = fetchFalso([quebrado, ...amostraResumo.slice(1, 4)]);
    const r = await importarTudo({ salvar: async () => {} }, { fetch: fn, esperar: semEspera });
    expect(r.importados).toBe(3);
    expect(r.falhas).toHaveLength(1);
  });

  it('destino JSONL grava um post por linha', async () => {
    const arquivo = join(await mkdtemp(join(tmpdir(), 'pd-blogger-')), 'sub', 'posts.jsonl');
    const { fn } = fetchFalso();
    await importarTudo(destinoJsonl(arquivo), { fetch: fn, esperar: semEspera, limite: 5 });
    const linhas = (await readFile(arquivo, 'utf8')).trim().split('\n');
    expect(linhas).toHaveLength(5);
    expect(JSON.parse(linhas[0]!).urlPath).toMatch(/^\/2026\/12\//);
  });
});
