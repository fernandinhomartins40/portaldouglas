import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { schema } from '@pd/db';
import { HEADER_CSRF, NOME_COOKIE_SESSAO, type Papel } from '@pd/shared';
import { caminhoMateria, dataPorExtenso, gerarSlug, textoFalecimento } from '../src/rotas/redacao-texto.js';
import { abrirSessao } from '../src/sessoes.js';
import { criarMateria, preparar } from './ajuda.js';

let t: Awaited<ReturnType<typeof preparar>>;
let pasta: string;
let editor: string;
let assessoria: string;

async function sessao(papel: Papel, email: string): Promise<string> {
  const [u] = await t.db.insert(schema.usuarios).values({ nome: papel, email, papel, totpAtivadoEm: new Date() }).returning();
  const { token } = await abrirSessao(t.db, u!.id, {});
  await t.db.update(schema.sessoes).set({ doisFatoresEm: new Date() }).where(eq(schema.sessoes.usuarioId, u!.id));
  return token;
}

beforeAll(async () => {
  pasta = await mkdtemp(join(tmpdir(), 'pd-midia-'));
  t = await preparar({ midiaDir: pasta });
  editor = await sessao('editor', 'editor@exemplo.com');
  assessoria = await sessao('assessoria', 'assessoria@exemplo.com');
});
afterAll(async () => {
  await t.fechar();
  await rm(pasta, { recursive: true, force: true });
});

const req = (method: 'GET' | 'POST' | 'PUT', url: string, payload?: object, token = editor) =>
  t.app.inject({ method, url, headers: { [HEADER_CSRF]: '1' }, cookies: { [NOME_COOKIE_SESSAO]: token }, ...(payload ? { payload } : {}) });

const materia = (extra: object = {}) => ({
  titulo: 'Acidente na PR-466 deixa dois feridos em Palmital',
  resumo: 'Batida entre carro e caminhão.',
  corpoHtml: '<p>Texto <strong>forte</strong><script>alert(1)</script></p><p><a href="javascript:alert(1)">x</a></p>',
  cidadeSlug: 'palmital',
  editoriaSlug: 'geral',
  tags: ['trânsito', 'trânsito'],
  acao: 'rascunho',
  ...extra,
});

describe('regras de texto', () => {
  it('slug e URL no padrão do Blogger, com mês de Brasília', () => {
    expect(gerarSlug('Ação da PM em São João: 3 presos!')).toBe('acao-da-pm-em-sao-joao-3-presos');
    expect(gerarSlug('palavra '.repeat(30)).length).toBeLessThanOrEqual(80);
    // 1º de janeiro 01:00 UTC ainda é 31 de dezembro em Brasília
    expect(caminhoMateria(new Date('2027-01-01T01:00:00Z'), 'x')).toBe('/2026/12/x.html');
  });

  it('nota de falecimento a partir dos dados', () => {
    expect(dataPorExtenso('2026-12-14T19:00:00Z')).toBe('segunda-feira, 14 de dezembro, às 16h');
    expect(dataPorExtenso('2026-12-15T11:30:00Z')).toBe('terça-feira, 15 de dezembro, às 8h30');
    const t1 = textoFalecimento(
      { nome: 'Maria <da> Silva', idade: 82, cidadeSlug: 'palmital', velorioEm: '2026-12-14T19:00:00Z', velorioLocal: 'Capela Mortuária', sepultamentoEm: null, sepultamentoLocal: 'Cemitério Municipal', fotoUrl: null },
      'Palmital',
    );
    expect(t1.titulo).toBe('Nota de falecimento: Maria <da> Silva, aos 82 anos');
    expect(t1.resumo).toContain('faleceu, aos 82 anos, em Palmital.');
    expect(t1.corpoHtml).toContain('<strong>Maria &lt;da&gt; Silva</strong>');
    expect(t1.corpoHtml).toContain('<strong>Velório:</strong> Capela Mortuária, segunda-feira, 14 de dezembro, às 16h.');
    expect(t1.corpoHtml).toContain('<strong>Sepultamento:</strong> Cemitério Municipal.');
  });
});

describe('matérias da redação', () => {
  it('sem sessão é 401; assessoria não entra; sem o cabeçalho anti-CSRF é 403', async () => {
    expect((await t.app.inject({ method: 'GET', url: '/api/redacao/materias' })).statusCode).toBe(401);
    expect((await req('GET', '/api/redacao/materias', undefined, assessoria)).statusCode).toBe(403);
    const r = await t.app.inject({ method: 'POST', url: '/api/redacao/materias', cookies: { [NOME_COOKIE_SESSAO]: editor }, payload: materia() });
    expect(r.json().codigo).toBe('csrf');
  });

  it('rascunho não aparece no portal; publicar gera a URL, sanitiza e avança atualizada_em', async () => {
    const r = await req('POST', '/api/redacao/materias', materia());
    expect(r.statusCode).toBe(201);
    const m = r.json();
    expect(m).toMatchObject({ status: 'rascunho', origem: 'redacao', tags: ['trânsito'], cidadeSlug: 'palmital' });
    expect(m.corpoHtml).toBe('<p>Texto <strong>forte</strong></p><p><a>x</a></p>');
    expect((await t.app.inject({ method: 'GET', url: `/api/public/materias${m.url.replace('.html', '')}` })).statusCode).toBe(404);

    const p = (await req('PUT', `/api/redacao/materias/${m.id}`, materia({ acao: 'publicar' }))).json();
    expect(p.status).toBe('publicada');
    expect(p.url).toMatch(/^\/\d{4}\/\d{2}\/acidente-na-pr-466-deixa-dois-feridos-em-palmital\.html$/);
    expect(Date.parse(p.atualizadaEm)).toBeGreaterThanOrEqual(Date.parse(m.atualizadaEm));
    const pub = await t.app.inject({ method: 'GET', url: `/api/public/materias${p.url}` });
    expect(pub.json()).toMatchObject({ titulo: materia().titulo, origem: 'redacao', autor: { nome: 'editor' } });

    // título novo depois de publicada não muda a URL; mesmo título em outra matéria ganha "-2"
    const e = (await req('PUT', `/api/redacao/materias/${m.id}`, materia({ acao: 'publicar', titulo: 'Outro título bem diferente' }))).json();
    expect(e.url).toBe(p.url);
    expect(e.publicadaEm).toBe(p.publicadaEm);
    const outra = (await req('POST', '/api/redacao/materias', materia({ acao: 'publicar' }))).json();
    expect(outra.url).toBe(p.url.replace('.html', '-2.html'));

    // despublicar tira do portal e mantém a URL
    const d = (await req('POST', `/api/redacao/materias/${m.id}/despublicar`)).json();
    expect(d.status).toBe('rascunho');
    expect((await t.app.inject({ method: 'GET', url: `/api/public/materias${p.url}` })).statusCode).toBe(404);
  });

  it('matéria do Blogger editada no painel fica com atualizada_em mais nova e mantém a origem', async () => {
    const b = await criarMateria(t.db, { slug: 'do-blogger', atualizadaEm: new Date('2020-01-01T00:00:00Z') });
    const e = (await req('PUT', `/api/redacao/materias/${b.id}`, materia({ acao: 'publicar' }))).json();
    expect(e.origem).toBe('blogger');
    expect(e.url).toBe(b.urlPath);
    expect(Date.parse(e.atualizadaEm)).toBeGreaterThan(Date.parse('2020-01-02T00:00:00Z'));
  });

  it('agendar exige data futura e não vaza no portal antes da hora', async () => {
    const sem = await req('POST', '/api/redacao/materias', materia({ acao: 'agendar' }));
    expect(sem.statusCode).toBe(400);
    expect(sem.json().campos.publicarEm).toBeDefined();
    const em = new Date(Date.now() + 3 * 3600_000).toISOString();
    const a = (await req('POST', '/api/redacao/materias', materia({ acao: 'agendar', publicarEm: em, titulo: 'Matéria agendada para depois' }))).json();
    expect(a.status).toBe('agendada');
    expect((await t.app.inject({ method: 'GET', url: `/api/public/materias${a.url}` })).statusCode).toBe(404);
    const lista = (await req('GET', '/api/redacao/materias?status=agendada')).json();
    expect(lista.itens.map((i: { id: string }) => i.id)).toEqual([a.id]);
  });

  it('valida editoria e cidade', async () => {
    const r = await req('POST', '/api/redacao/materias', materia({ editoriaSlug: 'nao-existe' }));
    expect(r.statusCode).toBe(400);
    expect(r.json().campos).toEqual({ editoriaSlug: 'Editoria não encontrada.' });
  });

  it('lista com busca, filtros e paginação', async () => {
    for (let i = 0; i < 22; i++) await criarMateria(t.db, { slug: `lista-${i}`, titulo: `Feira de Laranjal ${i}`, cidade: 'laranjal' });
    const p1 = (await req('GET', '/api/redacao/materias?busca=feira%20de%20laranjal&cidade=laranjal&status=publicada')).json();
    expect(p1.total).toBe(22);
    expect(p1.itens).toHaveLength(20);
    expect(p1.itens[0]).toMatchObject({ status: 'publicada', cidade: 'Laranjal', editoria: 'Geral' });
    const p2 = (await req('GET', '/api/redacao/materias?busca=feira%20de%20laranjal&pagina=2')).json();
    expect(p2.itens).toHaveLength(2);
    expect((await req('GET', '/api/redacao/materias?busca=%25')).json().total).toBe(0);
    expect((await req('GET', '/api/redacao/materias?status=qualquer')).statusCode).toBe(400);
  });
});

describe('falecimentos e mídia', () => {
  it('gera a matéria na editoria falecimentos e guarda os dados', async () => {
    const f = { nome: 'João da Silva', idade: 75, cidadeSlug: 'palmital', velorioLocal: 'Capela Mortuária', velorioEm: '2026-12-14T19:00:00Z' };
    const r = await req('POST', '/api/redacao/falecimentos', { falecimento: f, acao: 'publicar' });
    expect(r.statusCode).toBe(201);
    const m = r.json();
    expect(m).toMatchObject({ editoriaSlug: 'falecimentos', status: 'publicada', titulo: 'Nota de falecimento: João da Silva, aos 75 anos' });
    expect(m.falecimento).toMatchObject({ nome: 'João da Silva', idade: 75, sepultamentoLocal: null });
    const home = (await t.app.inject({ method: 'GET', url: '/api/public/home' })).json();
    expect(home.falecimentos.map((x: { id: string }) => x.id)).toContain(m.id);

    const e = (await req('PUT', `/api/redacao/falecimentos/${m.id}`, { falecimento: { ...f, idade: 76 }, acao: 'publicar' })).json();
    expect(e.titulo).toContain('76 anos');
    expect((await req('POST', '/api/redacao/falecimentos', { falecimento: { nome: '' }, acao: 'publicar' })).statusCode).toBe(400);
  });

  it('upload guarda a imagem em MIDIA_DIR e devolve /midia/...; recusa o que não é imagem', async () => {
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(20)]);
    const enviar = (corpo: Buffer, tipo: string) =>
      t.app.inject({ method: 'POST', url: '/api/redacao/midia', headers: { [HEADER_CSRF]: '1', 'content-type': tipo }, cookies: { [NOME_COOKIE_SESSAO]: editor }, payload: corpo });
    const r = await enviar(png, 'image/png');
    expect(r.statusCode).toBe(201);
    const { url } = r.json();
    expect(url).toMatch(/^\/midia\/\d{4}\/\d{2}\/[0-9a-f]{32}\.png$/);
    expect(await readFile(join(pasta, url.replace('/midia/', '')))).toEqual(png);
    expect((await t.app.inject({ method: 'GET', url })).statusCode).toBe(200);
    expect((await enviar(Buffer.from('<svg onload=alert(1)>'), 'image/png')).statusCode).toBe(400);
  });
});
