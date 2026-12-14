import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ErroApi } from './api';
import { deCampoData, embrulharYoutube, formatarData, iaIndisponivel, paraCampoData, tagsDeTexto } from './util';

const resposta = (status: number, corpo?: unknown) =>
  new Response(corpo === undefined ? null : JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });

afterEach(() => vi.unstubAllGlobals());

describe('api()', () => {
  it('manda cookie, cabeçalho anti-CSRF e JSON; aceita caminho com ou sem /api', async () => {
    const f = vi.fn(async (_u: string, _i?: RequestInit) => resposta(200, { ok: true }));
    vi.stubGlobal('fetch', f);
    expect(await api('/api/redacao/materias', { method: 'POST', body: '{}' })).toEqual({ ok: true });
    await api('/anuncios');
    expect(f.mock.calls.map((c) => c[0])).toEqual(['/api/redacao/materias', '/api/anuncios']);
    const init = f.mock.calls[0]![1]!;
    const h = new Headers(init.headers);
    expect(init.credentials).toBe('include');
    expect(h.get('x-pd-csrf')).toBe('1');
    expect(h.get('content-type')).toBe('application/json');
  });

  it('erro da API vira ErroApi com mensagem, código e campos', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => resposta(400, { erro: 'Confira.', codigo: 'validacao', campos: { titulo: 'Escreva um título.' } })));
    const e = (await api('/api/x').catch((x: unknown) => x)) as ErroApi;
    expect(e).toBeInstanceOf(ErroApi);
    expect(e).toMatchObject({ message: 'Confira.', status: 400, codigo: 'validacao', campos: { titulo: 'Escreva um título.' } });
  });

  it('sem corpo usa a mensagem padrão; falha de rede vira sem_conexao', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('x', { status: 503 })));
    const e = (await api('/api/x').catch((x: unknown) => x)) as ErroApi;
    expect(e.message).toMatch(/Algo deu errado/);
    expect(iaIndisponivel(e)).toBe(true);
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    expect(await api('/api/x').catch((x: unknown) => x)).toMatchObject({ status: 0, codigo: 'sem_conexao' });
  });

  it('204 devolve undefined', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })));
    expect(await api('/api/auth/logout', { method: 'POST' })).toBeUndefined();
  });
});

describe('utilidades', () => {
  it('data do campo datetime-local ida e volta', () => {
    const iso = '2026-12-14T19:05:00.000Z';
    expect(deCampoData(paraCampoData(iso))).toBe(iso);
    expect(deCampoData('')).toBeNull();
    expect(paraCampoData(null)).toBe('');
  });

  it('data curta', () => {
    const agora = new Date(2026, 11, 14, 20, 0);
    expect(formatarData(new Date(2026, 11, 14, 9, 5).toISOString(), agora)).toBe('14/12 às 09:05');
    expect(formatarData(new Date(2025, 0, 2).toISOString(), agora)).toBe('02/01/2025');
  });

  it('tags sem repetição nem vazias', () => {
    expect(tagsDeTexto(' trânsito, PR-466 ,, trânsito ')).toEqual(['trânsito', 'PR-466']);
  });

  it('vídeo do YouTube solto ou numa div vira o bloco que o editor entende', () => {
    const v = '<iframe src="https://www.youtube.com/embed/abc123" width="640" height="360" allowfullscreen=""></iframe>';
    expect(embrulharYoutube(`<p>a</p>${v}`)).toBe(`<p>a</p><div data-youtube-video="">${v}</div>`);
    expect(embrulharYoutube(`<div style="text-align:center">${v}</div>`)).toBe(`<div data-youtube-video="">${v}</div>`);
    // outros iframes e divs com texto não mudam
    expect(embrulharYoutube('<div><p>x</p></div><iframe src="https://www.blogger.com/video.g"></iframe>')).toBe(
      '<div><p>x</p></div><iframe src="https://www.blogger.com/video.g"></iframe>',
    );
  });
});
