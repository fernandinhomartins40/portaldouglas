import { afterEach, describe, expect, it, vi } from 'vitest';
import { criarDadosExemplo } from './exemplo';
import { criarDadosHttp, ErroApi } from './http';

describe('dados de exemplo', () => {
  const d = criarDadosExemplo();

  it('monta a home da região', async () => {
    const h = await d.home();
    expect(h.plantao?.titulo).toBe('Morador de Palmital está desaparecido; família pede ajuda para encontrá-lo');
    expect(h.manchete?.titulo).toMatch(/^Colisão frontal/);
    expect(h.destaques).toHaveLength(2);
    expect(h.linhaDoDia.length).toBeGreaterThan(0);
    expect(h.linhaDoDia.every((m) => !m.patrocinada)).toBe(true);
    expect(h.porCidade.map((c) => c.cidade.slug)).toEqual(['palmital', 'laranjal', 'santa-maria-do-oeste']);
    expect(h.falecimentos[0]?.titulo).toBe('Palmital se despede de [Nome], aos 62 anos');
  });

  it('filtra a home pela cidade', async () => {
    const h = await d.home('laranjal');
    expect(h.manchete?.cidade?.slug).toBe('laranjal');
    expect(h.porCidade[0]?.cidade.slug).toBe('laranjal');
  });

  it('não tem emoji, caixa alta nem nome de falecido', async () => {
    const { itens } = await d.materias({ editoria: 'falecimentos' });
    expect(itens.every((m) => m.titulo.includes('[Nome]'))).toBe(true);
    let cursor: string | undefined;
    do {
      const p = await d.materias({ cursor });
      for (const m of p.itens) {
        expect(m.titulo).not.toMatch(/\p{Extended_Pictographic}/u);
        expect(m.titulo).not.toMatch(/\b[A-ZÀ-Ú]{4,}\b.*\b[A-ZÀ-Ú]{4,}\b.*\b[A-ZÀ-Ú]{4,}\b/);
      }
      cursor = p.proximo ?? undefined;
    } while (cursor);
  });

  it('pagina por cursor sem repetir', async () => {
    const p1 = await d.materias({});
    const p2 = await d.materias({ cursor: p1.proximo ?? undefined });
    expect(p1.itens).toHaveLength(12);
    expect(p1.proximo).toBe('12');
    expect(p2.itens[0]?.id).not.toBe(p1.itens[0]?.id);
    expect((await d.materias({ cursor: 'lixo' })).itens[0]?.id).toBe(p1.itens[0]?.id);
  });

  it('acha a matéria pela rota do Blogger', async () => {
    const m = await d.materia('2026', '12', 'carreta-carregada-tomba-em-nova-tebas');
    expect(m?.cidade?.nome).toBe('Nova Tebas');
    expect(m?.corpoHtml).toContain('<p>');
    expect(await d.materia('2026', '12', 'nao-existe')).toBeNull();
  });
});

describe('dados pela API', () => {
  afterEach(() => vi.unstubAllGlobals());

  function stub(status: number, corpo: unknown = {}) {
    const f = vi.fn(async () => new Response(JSON.stringify(corpo), { status }));
    vi.stubGlobal('fetch', f);
    return f;
  }

  it('monta as URLs do contrato', async () => {
    const f = stub(200, { itens: [], proximo: null });
    const urls = () => f.mock.calls.map((c: unknown[]) => String(c[0]));
    const d = criarDadosHttp('http://api:3000/');
    await d.materias({ cidade: 'palmital', cursor: 'abc' });
    await d.home('laranjal');
    await d.materia('2026', '12', 'a b');
    expect(urls()).toEqual([
      'http://api:3000/api/public/materias?cidade=palmital&cursor=abc',
      'http://api:3000/api/public/home?cidade=laranjal',
      'http://api:3000/api/public/materias/2026/12/a%20b',
    ]);
  });

  it('cai para a home da região quando a cidade não existe', async () => {
    const f = vi.fn(async (u: string) =>
      u.includes('cidade=') ? new Response('{}', { status: 404 }) : new Response('{"manchete":null}', { status: 200 }),
    );
    vi.stubGlobal('fetch', f);
    expect(await criarDadosHttp('http://x').home('nao-existe')).toEqual({ manchete: null });
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('anúncio fora do ar não derruba a página', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    stub(500);
    expect(await criarDadosHttp('http://x').anuncios()).toEqual([]);
    stub(404);
    expect(await criarDadosHttp('http://x').anuncios()).toEqual([]);
  });

  it('devolve null em 404 da matéria e erro nos outros casos', async () => {
    stub(404);
    expect(await criarDadosHttp('http://x').materia('2026', '12', 'a')).toBeNull();
    stub(500);
    await expect(criarDadosHttp('http://x').cidades()).rejects.toBeInstanceOf(ErroApi);
  });
});
