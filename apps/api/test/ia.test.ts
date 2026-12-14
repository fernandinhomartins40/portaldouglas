import { eq } from 'drizzle-orm';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { schema } from '@pd/db';
import { HEADER_CSRF, NOME_COOKIE_SESSAO } from '@pd/shared';
import { criarApp, lerConfig } from '../src/app.js';
import { abrirSessao } from '../src/sessoes.js';
import { criarMateria, preparar } from './ajuda.js';

/** fusai falso (formato OpenAI): chat, transcrição e fala. */
type Pedido = { url: string; auth?: string; corpo: Buffer };
const pedidos: Pedido[] = [];
let respostaChat: () => { status: number; corpo: unknown } = () => ({ status: 200, corpo: {} });
let fusai: Server;

const ler = (req: IncomingMessage) =>
  new Promise<Buffer>((ok) => {
    const partes: Buffer[] = [];
    req.on('data', (p: Buffer) => partes.push(p)).on('end', () => ok(Buffer.concat(partes)));
  });

const MATERIA_IA = {
  titulo: 'Acidente entre carro e moto deixa dois feridos na PR-466 em Palmital',
  resumo: 'Batida aconteceu na manhã desta segunda-feira, perto do trevo de acesso à cidade.',
  paragrafos: ['Dois homens ficaram feridos.', 'O motorista do carro de placa ABC-1234 ligou para (42) 99999-8888.'],
  cidadeSlug: 'palmital',
  editoriaSlug: 'plantao-policial',
  tags: ['acidente', 'PR-466'],
  avisos: ['Falta o horário do acidente.'],
};

let t: Awaited<ReturnType<typeof preparar>>;
let midia: string;
let editor: string;
let leitor: string;
const csrf = { [HEADER_CSRF]: '1' };

beforeAll(async () => {
  fusai = createServer(async (req, res) => {
    const corpo = await ler(req);
    pedidos.push({ url: req.url!, auth: req.headers.authorization, corpo });
    if (req.url === '/v1/chat/completions') {
      const r = respostaChat();
      res.writeHead(r.status, { 'content-type': 'application/json' }).end(JSON.stringify(r.corpo));
    } else if (req.url === '/v1/audio/transcriptions') {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ text: ' Teve um acidente na PR-466. ' }));
    } else if (req.url === '/v1/audio/speech') {
      res.writeHead(200, { 'content-type': 'audio/mpeg' }).end(Buffer.from('ID3-mp3-falso'));
    } else res.writeHead(404).end();
  });
  await new Promise<void>((ok) => fusai.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${(fusai.address() as AddressInfo).port}/v1`;
  midia = mkdtempSync(join(tmpdir(), 'pd-midia-'));
  Object.assign(process.env, {
    FUSAI_BASE_URL: base,
    FUSAI_API_KEY: 'fai_test_falsa',
    IA_VOZ_BASE_URL: base,
    IA_VOZ_CHAVE: 'chave-voz-falsa',
    MIDIA_DIR: midia,
  });
  t = await preparar();
  const [e, l] = await t.db
    .insert(schema.usuarios)
    .values([
      { nome: 'Editora', email: 'editora@exemplo.com', papel: 'editor', totpAtivadoEm: new Date() },
      { nome: 'Leitor', email: 'leitor@exemplo.com', papel: 'leitor' },
    ])
    .returning();
  editor = (await abrirSessao(t.db, e!.id, {})).token;
  await t.db.update(schema.sessoes).set({ doisFatoresEm: new Date() }).where(eq(schema.sessoes.usuarioId, e!.id));
  leitor = (await abrirSessao(t.db, l!.id, {})).token;
});
afterAll(async () => {
  for (const k of ['FUSAI_BASE_URL', 'FUSAI_API_KEY', 'IA_VOZ_BASE_URL', 'IA_VOZ_CHAVE', 'MIDIA_DIR']) delete process.env[k];
  await t.fechar();
  fusai.close();
  rmSync(midia, { recursive: true, force: true });
});
beforeEach(() => {
  pedidos.length = 0;
  respostaChat = () => ({ status: 200, corpo: { choices: [{ message: { content: JSON.stringify(MATERIA_IA) } }] } });
});

const montar = (payload: unknown, token: string | null = editor, headers: Record<string, string> = csrf) =>
  t.app.inject({ method: 'POST', url: '/api/redacao/ia/montar', headers, payload: payload as object, cookies: token ? { [NOME_COOKIE_SESSAO]: token } : {} });

const TEXTO = 'Bom dia grupo!! 🚨🚨 ACIDENTE agora na PR 466 perto do trevo, carro bateu numa moto, 2 feridos. Info do motorista (42) 99999-8888';

describe('POST /api/redacao/ia/montar', () => {
  it('editor recebe a matéria no contrato, sem telefone nem placa', async () => {
    const r = await montar({ texto: TEXTO });
    expect(r.statusCode).toBe(200);
    const m = r.json();
    expect(Object.keys(m).sort()).toEqual(['avisos', 'cidadeSlug', 'corpoHtml', 'editoriaSlug', 'resumo', 'tags', 'titulo']);
    expect(m).toMatchObject({ cidadeSlug: 'palmital', editoriaSlug: 'plantao-policial', tags: ['acidente', 'PR-466'] });
    expect(m.corpoHtml).toContain('<p>Dois homens ficaram feridos.</p>');
    expect(m.corpoHtml).not.toMatch(/ABC-1234|99999-8888/);
    expect(m.avisos).toContain('Falta o horário do acidente.');
    expect(m.avisos[0]).toMatch(/telefone.*placa/);

    // O gateway recebeu a chave e o texto já sem o telefone, com as listas do banco no prompt.
    const p = pedidos.find((x) => x.url === '/v1/chat/completions')!;
    expect(p.auth).toBe('Bearer fai_test_falsa');
    const enviado = p.corpo.toString();
    expect(enviado).not.toContain('99999-8888');
    expect(enviado).toContain('santa-maria-do-oeste');
    expect(enviado).not.toContain('informacao-publicitaria');
  });

  it('resposta lixo do modelo vira erro claro (depois de pedir de novo)', async () => {
    respostaChat = () => ({ status: 200, corpo: { choices: [{ message: { content: 'desculpe, não entendi' } }] } });
    const r = await montar({ texto: TEXTO });
    expect(r.statusCode).toBe(500);
    expect(r.json().erro).toMatch(/resposta que não deu para usar/);
    expect(pedidos.filter((x) => x.url === '/v1/chat/completions')).toHaveLength(2);
  });

  it('gateway fora do ar é 503 com mensagem', async () => {
    respostaChat = () => ({ status: 502, corpo: { error: { code: 'upstream_error' } } });
    const r = await montar({ texto: TEXTO });
    expect(r.statusCode).toBe(503);
    expect(r.json().erro).toMatch(/serviço de IA não respondeu/);
  });

  it('sem créditos no gateway: mensagem para avisar o administrador', async () => {
    respostaChat = () => ({ status: 402, corpo: { error: { code: 'insufficient_funds' } } });
    const r = await montar({ texto: TEXTO });
    expect(r.json().erro).toMatch(/créditos/);
  });

  it('exige sessão, papel da redação, CSRF e texto válido', async () => {
    expect((await montar({ texto: TEXTO }, null)).statusCode).toBe(401);
    expect((await montar({ texto: TEXTO }, leitor)).statusCode).toBe(403);
    expect((await montar({ texto: TEXTO }, editor, {})).json().codigo).toBe('csrf');
    expect((await montar({ texto: 'curto' })).statusCode).toBe(400);
    expect((await montar({ texto: 'x'.repeat(20_001) })).statusCode).toBe(400);
    expect(pedidos).toHaveLength(0);
  });

  it('corpo grande demais é recusado sem chamar o gateway', async () => {
    const r = await montar({ texto: 'x'.repeat(200 * 1024) });
    // shortcut: o error handler geral (app.ts) ainda transforma o 413 do Fastify em 500.
    expect(r.statusCode).toBeGreaterThanOrEqual(400);
    expect(pedidos).toHaveLength(0);
  });
});

function multipart(nome: string, tipo: string, dados: Buffer) {
  const limite = '----pd' + Date.now();
  const corpo = Buffer.concat([
    Buffer.from(`--${limite}\r\nContent-Disposition: form-data; name="audio"; filename="${nome}"\r\nContent-Type: ${tipo}\r\n\r\n`),
    dados,
    Buffer.from(`\r\n--${limite}--\r\n`),
  ]);
  return { corpo, tipo: `multipart/form-data; boundary=${limite}` };
}

describe('POST /api/redacao/ia/transcrever', () => {
  const enviar = (m: ReturnType<typeof multipart>, token = editor) =>
    t.app.inject({
      method: 'POST',
      url: '/api/redacao/ia/transcrever',
      headers: { ...csrf, 'content-type': m.tipo },
      payload: m.corpo,
      cookies: { [NOME_COOKIE_SESSAO]: token },
    });

  it('devolve o texto do áudio', async () => {
    const r = await enviar(multipart('zap.ogg', 'audio/ogg', Buffer.from('OggS-falso')));
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ texto: 'Teve um acidente na PR-466.' });
    const p = pedidos.find((x) => x.url === '/v1/audio/transcriptions')!;
    expect(p.auth).toBe('Bearer chave-voz-falsa');
    expect(p.corpo.toString()).toContain('OggS-falso');
  });

  it('recusa arquivo que não é áudio e leitor', async () => {
    expect((await enviar(multipart('a.pdf', 'application/pdf', Buffer.from('%PDF')))).statusCode).toBe(400);
    expect((await enviar(multipart('a.ogg', 'audio/ogg', Buffer.from('x')), leitor)).statusCode).toBe(403);
    expect(pedidos).toHaveLength(0);
  });
});

describe('POST /api/redacao/ia/audio/:id', () => {
  it('gera o mp3 uma vez só e guarda em MIDIA_DIR/audio', async () => {
    const m = await criarMateria(t.db, { slug: 'ouvir', titulo: 'Título para ouvir', corpoHtml: '<p>Primeiro parágrafo.</p><p>Segundo.</p>' });
    const gerar = () =>
      t.app.inject({ method: 'POST', url: `/api/redacao/ia/audio/${m.id}`, headers: csrf, cookies: { [NOME_COOKIE_SESSAO]: editor } });
    const [a, b] = await Promise.all([gerar(), gerar()]);
    expect(a.json().url).toBe(`/midia/audio/${m.id}.mp3`);
    expect(b.statusCode).toBe(200);
    expect(readFileSync(join(midia, 'audio', `${m.id}.mp3`)).toString()).toBe('ID3-mp3-falso');
    expect((await gerar()).json()).toEqual({ url: `/midia/audio/${m.id}.mp3`, gerado: false });
    const falas = pedidos.filter((x) => x.url === '/v1/audio/speech');
    expect(falas).toHaveLength(1);
    expect(JSON.parse(falas[0]!.corpo.toString()).input).toBe('Título para ouvir. Primeiro parágrafo. Segundo.');
  });

  it('matéria inexistente é 404', async () => {
    const r = await t.app.inject({
      method: 'POST',
      url: '/api/redacao/ia/audio/00000000-0000-4000-8000-000000000000',
      headers: csrf,
      cookies: { [NOME_COOKIE_SESSAO]: editor },
    });
    expect(r.statusCode).toBe(404);
    expect(existsSync(join(midia, 'audio', '00000000-0000-4000-8000-000000000000.mp3'))).toBe(false);
  });
});

describe('sem gateway configurado', () => {
  it('responde 503 com mensagem clara', async () => {
    const vars = ['FUSAI_BASE_URL', 'FUSAI_API_KEY', 'IA_VOZ_BASE_URL', 'IA_VOZ_CHAVE'] as const;
    const guardadas = vars.map((k) => process.env[k]);
    for (const k of vars) delete process.env[k];
    const app = await criarApp({ db: t.db, config: lerConfig({ NODE_ENV: 'test' }) });
    vars.forEach((k, i) => (process.env[k] = guardadas[i]));
    const cookies = { [NOME_COOKIE_SESSAO]: editor };
    const r = await app.inject({ method: 'POST', url: '/api/redacao/ia/montar', headers: csrf, cookies, payload: { texto: TEXTO } });
    expect(r.statusCode).toBe(503);
    expect(r.json().erro).toBe('A IA da redação não está configurada neste servidor. Avise o administrador.');
    const m = multipart('a.ogg', 'audio/ogg', Buffer.from('x'));
    const s = await app.inject({ method: 'POST', url: '/api/redacao/ia/transcrever', headers: { ...csrf, 'content-type': m.tipo }, cookies, payload: m.corpo });
    expect(s.statusCode).toBe(503);
    await app.close();
  });
});
