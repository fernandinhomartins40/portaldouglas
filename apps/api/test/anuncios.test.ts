import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { schema, type BancoDados } from '@pd/db';
import { criarBancoTeste } from '@pd/db/teste';
import { HEADER_CSRF, NOME_COOKIE_SESSAO } from '@pd/shared';
import { criarApp, lerConfig } from '../src/app.js';
import { criarAsaasFalso } from '../src/rotas/anuncios-asaas.js';
import { gerarBrCode } from '../src/rotas/anuncios-pix.js';
import { criarFiltroRepeticao, diaBrasilia, ehRobo } from '../src/rotas/anuncios-publico.js';
import { abrirSessao } from '../src/sessoes.js';

const TOKEN_WEBHOOK = 'token-do-webhook-de-teste-com-32-caracteres';
const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile';
const asaas = criarAsaasFalso();
let t: { db: BancoDados; app: FastifyInstance; fechar: () => Promise<void> };
let dono: string;
let editor: string;
let midiaDir: string;

beforeAll(async () => {
  midiaDir = await mkdtemp(join(tmpdir(), 'pd-midia-'));
  const banco = await criarBancoTeste({ seed: true });
  const config = { ...lerConfig({ NODE_ENV: 'test' }), midiaDir, asaas: { apiKey: 'falsa', baseUrl: 'http://asaas.invalido', webhookToken: TOKEN_WEBHOOK } };
  const app = await criarApp({ db: banco.db, asaas, config });
  t = { db: banco.db, app, fechar: async () => (await app.close(), await banco.fechar()) };
  const [u1, u2] = await t.db
    .insert(schema.usuarios)
    .values([
      { nome: 'Douglas', email: 'douglas@exemplo.com', papel: 'dono' },
      { nome: 'Editor', email: 'editor@exemplo.com', papel: 'editor' },
    ])
    .returning();
  dono = (await abrirSessao(t.db, u1!.id, {})).token;
  editor = (await abrirSessao(t.db, u2!.id, {})).token;
});
afterAll(() => t.fechar());

type Metodo = 'GET' | 'POST' | 'PUT' | 'DELETE';
const chamar = (method: Metodo, url: string, payload?: unknown, token = dono) =>
  t.app.inject({ method, url, payload: payload as object, headers: { [HEADER_CSRF]: '1' }, cookies: token ? { [NOME_COOKIE_SESSAO]: token } : {} });
const publico = (url: string, ua = UA, ip = '10.1.1.1') => t.app.inject({ method: 'GET', url, headers: { 'user-agent': ua }, remoteAddress: ip });
const slugs = async (url: string) => ((await publico(url)).json() as { slug: string }[]).map((a) => a.slug);
const hoje = () => diaBrasilia(new Date());
const somaDias = (n: number) => diaBrasilia(new Date(Date.now() + n * 86_400_000));

let anuncianteId: number;
let anuncioId: number;

describe('gestão', () => {
  it('pede login e a permissão anuncios:gerir', async () => {
    expect((await chamar('GET', '/api/anuncios', undefined, '')).statusCode).toBe(401);
    expect((await chamar('GET', '/api/anuncios', undefined, editor)).statusCode).toBe(403);
    expect((await chamar('GET', '/api/anuncios')).statusCode).toBe(200);
  });

  it('seed ligou os anúncios aos anunciantes e marcou as prefeituras como institucionais', async () => {
    const r = (await chamar('GET', '/api/anuncios')).json();
    expect(r.itens).toHaveLength(22);
    expect(r.itens.every((a: { anuncianteId: number | null }) => a.anuncianteId)).toBe(true);
    expect(r.itens.find((a: { slug: string }) => a.slug === 'prefeitura-laranjal-faixa').tipo).toBe('institucional');
    expect(r.itens.find((a: { slug: string }) => a.slug === 'dubena-faixa').tipo).toBe('comercial');
  });

  it('cria anunciante e anúncio segmentado, com WhatsApp', async () => {
    const a = await chamar('POST', '/api/anuncios/anunciantes', { nome: 'Mercado Bom Preço', contato: 'Ana', whatsapp: '(42) 99999-1234', documento: '' });
    expect(a.statusCode).toBe(201);
    anuncianteId = a.json().id;
    expect(a.json().whatsapp).toBe('5542999991234');
    expect((await chamar('POST', '/api/anuncios/anunciantes', { nome: 'Mercado Bom Preço' })).statusCode).toBe(400);

    const r = await chamar('POST', '/api/anuncios', {
      anuncianteId,
      texto: 'Ofertas da semana',
      imagemUrl: '/midia/anuncios/x.webp',
      largura: 800,
      altura: 100,
      whatsapp: '42999991234',
      posicao: 'faixa',
      cidades: ['laranjal'],
      editorias: ['esporte-e-eventos'],
      inicio: hoje(),
      fim: somaDias(10),
    });
    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({ slug: 'mercado-bom-preco-faixa', anunciante: 'Mercado Bom Preço', inicio: hoje(), fim: somaDias(10) });
    anuncioId = r.json().id;
    // mesmo anunciante e formato: endereço novo
    const r2 = await chamar('POST', '/api/anuncios', { anuncianteId, texto: 'Outra', imagemUrl: '/x.png', largura: 800, altura: 100, posicao: 'faixa', ativo: false });
    expect(r2.json().slug).toBe('mercado-bom-preco-faixa-2');

    const erro = await chamar('POST', '/api/anuncios', { anuncianteId, texto: 'x', imagemUrl: 'javascript:1', largura: 1, altura: 1, posicao: 'faixa', link: 'ftp://x' });
    expect(erro.statusCode).toBe(400);
    expect(Object.keys(erro.json().campos)).toEqual(expect.arrayContaining(['imagemUrl', 'link', 'largura']));
  });

  it('renomear o anunciante atualiza o nome nos anúncios', async () => {
    await chamar('PUT', `/api/anuncios/anunciantes/${anuncianteId}`, { nome: 'Mercado Bom Preço Ltda', whatsapp: '5542999991234' });
    const [a] = await t.db.select().from(schema.anuncios).where(eq(schema.anuncios.id, anuncioId));
    expect(a!.anunciante).toBe('Mercado Bom Preço Ltda');
  });

  it('upload da arte confere tipo e tamanho', async () => {
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(100)]);
    const envio = (corpo: Buffer, tipo: string) =>
      t.app.inject({ method: 'POST', url: '/api/anuncios/arte', payload: corpo, headers: { [HEADER_CSRF]: '1', 'content-type': tipo }, cookies: { [NOME_COOKIE_SESSAO]: dono } });
    const ok = await envio(png, 'image/png');
    expect(ok.statusCode).toBe(201);
    expect(ok.json().url).toMatch(/^\/midia\/anuncios\/[0-9a-f]{32}\.png$/);
    expect(await readFile(join(midiaDir, ok.json().url.replace('/midia/', '')))).toEqual(png);
    expect((await envio(Buffer.from('<svg/>'), 'image/png')).statusCode).toBe(400);
    expect((await envio(Buffer.from('<svg/>'), 'image/svg+xml')).statusCode).toBe(400);
    expect((await envio(Buffer.concat([png, Buffer.alloc(3 * 1024 * 1024)]), 'image/png')).statusCode).toBe(400);
  });
});

describe('portal', () => {
  it('lista pública filtra por cidade, editoria e período sem quebrar a chamada sem filtro', async () => {
    expect(await slugs('/api/public/anuncios')).toContain('mercado-bom-preco-faixa');
    expect(await slugs('/api/public/anuncios?cidade=laranjal&editoria=esporte-e-eventos')).toContain('mercado-bom-preco-faixa');
    expect(await slugs('/api/public/anuncios?cidade=palmital')).not.toContain('mercado-bom-preco-faixa');
    expect(await slugs('/api/public/anuncios?cidade=laranjal&editoria=politica')).not.toContain('mercado-bom-preco-faixa');
    // anúncio sem alvo aparece em toda parte
    expect(await slugs('/api/public/anuncios?cidade=palmital&editoria=politica')).toContain('dubena-faixa');
    // inativo não aparece
    expect(await slugs('/api/public/anuncios')).not.toContain('mercado-bom-preco-faixa-2');
    // fora do período
    await t.db.update(schema.anuncios).set({ fim: new Date(Date.now() - 1000) }).where(eq(schema.anuncios.id, anuncioId));
    expect(await slugs('/api/public/anuncios')).not.toContain('mercado-bom-preco-faixa');
    await t.db.update(schema.anuncios).set({ fim: null }).where(eq(schema.anuncios.id, anuncioId));
    expect((await publico('/api/public/anuncios?cidade=Nao Valida')).statusCode).toBe(400);
  });

  it('conta visualização e clique uma vez por IP, ignora robô e leva o clique ao WhatsApp', async () => {
    const pixel = await publico('/api/public/anuncios/mercado-bom-preco-faixa/visto');
    expect(pixel.statusCode).toBe(200);
    expect(pixel.headers['content-type']).toBe('image/gif');
    expect(pixel.headers['cache-control']).toContain('no-store');
    await publico('/api/public/anuncios/mercado-bom-preco-faixa/visto'); // repetido
    await publico('/api/public/anuncios/mercado-bom-preco-faixa/visto', UA, '10.1.1.2');
    await publico('/api/public/anuncios/mercado-bom-preco-faixa/visto', 'Googlebot/2.1 (+http://www.google.com/bot.html)', '10.1.1.3');
    const clique = await publico('/api/public/anuncios/mercado-bom-preco-faixa/clique');
    expect(clique.statusCode).toBe(302);
    expect(clique.headers.location).toMatch(/^https:\/\/wa\.me\/5542999991234\?text=/);
    expect((await publico('/api/public/anuncios/afasma-faixa/clique')).headers.location).toBe('tel:+5542991615591');
    expect((await publico('/api/public/anuncios/nao-existe/clique')).headers.location).toBe('/');
    const [c] = await t.db.select().from(schema.anuncioContagens).where(eq(schema.anuncioContagens.anuncioId, anuncioId));
    expect(c).toMatchObject({ dia: hoje(), visualizacoes: 2, cliques: 1 });

    const lista = (await chamar('GET', '/api/anuncios')).json();
    expect(lista.itens.find((a: { id: number }) => a.id === anuncioId)).toMatchObject({ visualizacoes: 2, cliques: 1 });
  });

  it('filtro de repetição e detecção de robô', () => {
    const f = criarFiltroRepeticao(1000);
    expect(f('a', 0)).toBe(true);
    expect(f('a', 500)).toBe(false);
    expect(f('a', 1500)).toBe(true);
    expect(ehRobo(undefined)).toBe(true);
    expect(ehRobo('facebookexternalhit/1.1')).toBe(true);
    expect(ehRobo(UA)).toBe(false);
  });
});

describe('período eleitoral', () => {
  it('esconde e não deixa ativar publicidade institucional', async () => {
    expect(await slugs('/api/public/anuncios')).toContain('prefeitura-laranjal-faixa');
    const p = await chamar('POST', '/api/anuncios/periodos-eleitorais', { nome: 'Eleições municipais', inicio: somaDias(-1), fim: somaDias(30) });
    expect(p.statusCode).toBe(201);
    const lista = await slugs('/api/public/anuncios');
    expect(lista).not.toContain('prefeitura-laranjal-faixa');
    expect(lista).not.toContain('lourival-da-saude-lateral');
    expect(lista).toContain('dubena-faixa');

    const [pref] = await t.db.select().from(schema.anuncios).where(eq(schema.anuncios.slug, 'prefeitura-laranjal-faixa'));
    const corpo = { anuncianteId: pref!.anuncianteId, texto: pref!.texto, imagemUrl: pref!.imagemUrl, largura: pref!.largura, altura: pref!.altura, posicao: 'faixa', tipo: 'institucional' };
    const r = await chamar('PUT', `/api/anuncios/${pref!.id}`, { ...corpo, ativo: true });
    expect(r.statusCode).toBe(400);
    expect(r.json().erro).toContain('Período eleitoral');
    expect((await chamar('PUT', `/api/anuncios/${pref!.id}`, { ...corpo, ativo: false })).statusCode).toBe(200);
    expect((await chamar('POST', '/api/anuncios/cobrancas', { anuncioId: pref!.id, valorCentavos: 10000, inicio: hoje(), fim: hoje() })).statusCode).toBe(400);
    // comercial continua normal
    expect((await chamar('PUT', `/api/anuncios/${anuncioId}`, { anuncianteId, texto: 'Ofertas', imagemUrl: '/x.webp', largura: 800, altura: 100, posicao: 'faixa', whatsapp: '42999991234' })).statusCode).toBe(200);

    await chamar('DELETE', `/api/anuncios/periodos-eleitorais/${p.json().id}`);
    expect(await slugs('/api/public/anuncios')).toContain('lourival-da-saude-lateral');
  });
});

describe('cobrança por Pix manual', () => {
  let cobranca: string;
  let desligado: number;

  it('pede a chave Pix antes e valida a chave', async () => {
    desligado = (await t.db.select().from(schema.anuncios).where(eq(schema.anuncios.slug, 'mercado-bom-preco-faixa-2')))[0]!.id;
    const sem = await chamar('POST', '/api/anuncios/cobrancas', { anuncioId: desligado, valorCentavos: 15000, inicio: hoje(), fim: somaDias(29) });
    expect(sem.statusCode).toBe(400);
    expect(sem.json().erro).toContain('chave Pix');
    expect((await chamar('PUT', '/api/anuncios/pix', { chave: '123', nome: 'Douglas', cidade: 'Palmital' })).statusCode).toBe(400);
    const ok = await chamar('PUT', '/api/anuncios/pix', { chave: '(42) 99999-8888', nome: 'Douglas Souza', cidade: 'Palmital' });
    expect(ok.json().pix).toMatchObject({ chave: '+5542999998888', tipo: 'telefone' });
  });

  it('gera QR Code, copia e cola e mensagem de WhatsApp', async () => {
    const r = await chamar('POST', '/api/anuncios/cobrancas', { anuncioId: desligado, valorCentavos: 15000, inicio: hoje(), fim: somaDias(29) });
    expect(r.statusCode).toBe(201);
    const c = r.json();
    cobranca = c.id;
    expect(c.status).toBe('pendente');
    expect(c.pixCopiaECola).toBe(gerarBrCode({ chave: '+5542999998888', nome: 'Douglas Souza', cidade: 'Palmital', valorCentavos: 15000, txid: c.txid }));
    expect(c.qrCode).toMatch(/^data:image\/png;base64,/);
    expect(c.whatsappUrl).toMatch(/^https:\/\/wa\.me\/5542999991234\?text=/);
    expect(decodeURIComponent(c.whatsappUrl)).toContain(c.pixCopiaECola);
    expect(c.inicio).toBe(hoje());
    expect(c.fim).toBe(somaDias(29));
  });

  it('marcar como paga põe o anúncio no ar no período (e repetir não muda nada)', async () => {
    expect(await slugs('/api/public/anuncios')).not.toContain('mercado-bom-preco-faixa-2');
    const r = await chamar('POST', `/api/anuncios/cobrancas/${cobranca}/paga`, { pagaEm: hoje(), observacao: 'Pix recebido no Sicredi' });
    expect(r.json()).toMatchObject({ status: 'paga', pagaEm: hoje(), observacao: 'Pix recebido no Sicredi' });
    expect(await slugs('/api/public/anuncios')).toContain('mercado-bom-preco-faixa-2');
    const [a] = await t.db.select().from(schema.anuncios).where(eq(schema.anuncios.id, desligado));
    expect(diaBrasilia(a!.inicio!)).toBe(hoje());
    expect(diaBrasilia(new Date(a!.fim!.getTime() - 1))).toBe(somaDias(29));
    expect((await chamar('POST', `/api/anuncios/cobrancas/${cobranca}/paga`, { pagaEm: hoje() })).json().status).toBe('paga');
    expect((await chamar('POST', `/api/anuncios/cobrancas/${cobranca}/cancelar`)).statusCode).toBe(400);
  });

  it('cancela a pendente', async () => {
    const c = (await chamar('POST', '/api/anuncios/cobrancas', { anuncioId: desligado, valorCentavos: 5000, inicio: hoje(), fim: hoje() })).json();
    expect((await chamar('POST', `/api/anuncios/cobrancas/${c.id}/cancelar`)).json().status).toBe('cancelada');
    expect((await chamar('GET', `/api/anuncios/cobrancas?anuncianteId=${anuncianteId}`)).json()).toHaveLength(2);
  });
});

describe('relatório', () => {
  it('JSON com números, dias e o que foi pago; PDF', async () => {
    const q = `anuncianteId=${anuncianteId}&de=${somaDias(-7)}&ate=${hoje()}`;
    const r = (await chamar('GET', `/api/anuncios/relatorio?${q}`)).json();
    expect(r.total).toEqual({ visualizacoes: 2, cliques: 1 });
    expect(r.anuncios).toHaveLength(2);
    expect(r.dias).toEqual([{ dia: hoje(), visualizacoes: 2, cliques: 1 }]);
    expect(r.totalPagoCentavos).toBe(15000);
    expect(r.cobrancas.map((c: { status: string }) => c.status).sort()).toEqual(['cancelada', 'paga']);

    const pdf = await chamar('GET', `/api/anuncios/relatorio.pdf?${q}`);
    expect(pdf.statusCode).toBe(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.headers['content-disposition']).toContain('relatorio-mercado-bom-preco-ltda');
    expect(pdf.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');
    expect((await chamar('GET', `/api/anuncios/relatorio.pdf?${q}`, undefined, editor)).statusCode).toBe(403);
  });
});

describe('Asaas (opcional)', () => {
  it('cobra pelo Asaas falso e o webhook com token marca paga uma vez só', async () => {
    const sem = await chamar('POST', '/api/anuncios/cobrancas', { anuncioId, valorCentavos: 9900, inicio: hoje(), fim: hoje(), metodo: 'asaas' });
    expect(sem.json().erro).toContain('CPF ou CNPJ');
    await chamar('PUT', `/api/anuncios/anunciantes/${anuncianteId}`, { nome: 'Mercado Bom Preço Ltda', whatsapp: '5542999991234', documento: '11.222.333/0001-81' });
    const c = (await chamar('POST', '/api/anuncios/cobrancas', { anuncioId, valorCentavos: 9900, inicio: hoje(), fim: hoje(), metodo: 'asaas' })).json();
    expect(c.metodo).toBe('asaas');
    const [pagId, dados] = [...asaas.cobrancas.entries()].at(-1)!;
    expect(dados.value).toBe(99);

    const webhook = (token: string, id = 'evt_1', event = 'PAYMENT_RECEIVED', pagamento = pagId) =>
      t.app.inject({ method: 'POST', url: '/api/webhooks/asaas-anuncios', headers: { 'asaas-access-token': token }, payload: { id, event, payment: { id: pagamento } } });
    expect((await webhook('errado')).statusCode).toBe(401);
    expect((await webhook(TOKEN_WEBHOOK, 'evt_outro', 'PAYMENT_RECEIVED', 'pay_de_outra_aplicacao')).json()).toEqual({ ok: true });
    expect((await webhook(TOKEN_WEBHOOK)).json()).toEqual({ ok: true });
    expect((await webhook(TOKEN_WEBHOOK)).json()).toEqual({ ok: true, repetido: true });
    const depois = (await chamar('GET', `/api/anuncios/cobrancas/${c.id}`)).json();
    expect(depois).toMatchObject({ status: 'paga', observacao: 'Pago pelo Asaas' });
  });

  it('desligado sem as variáveis', () => {
    expect(lerConfig({}).asaas).toBeNull();
    expect(lerConfig({ ASAAS_API_KEY: 'x', ASAAS_WEBHOOK_TOKEN: 'y' }).asaas).toMatchObject({ baseUrl: 'https://api-sandbox.asaas.com/v3' });
  });
});
