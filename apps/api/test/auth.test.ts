import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { schema } from '@pd/db';
import { HEADER_CSRF, NOME_COOKIE_SESSAO } from '@pd/shared';
import { gerarHashSenha, hashToken } from '../src/sessoes.js';
import { preparar } from './ajuda.js';

let t: Awaited<ReturnType<typeof preparar>>;
const SENHA = 'senha-forte-de-teste';
beforeAll(async () => {
  t = await preparar();
  await t.db.insert(schema.usuarios).values({ nome: 'Douglas', email: 'douglas@exemplo.com', papel: 'dono', senhaHash: await gerarHashSenha(SENHA) });
});
afterAll(() => t.fechar());

const csrf = { [HEADER_CSRF]: '1' };
const login = (email: string, senha: string, headers: Record<string, string> = csrf) =>
  t.app.inject({ method: 'POST', url: '/api/auth/login', headers, payload: { email, senha } });
const me = (token?: string) =>
  t.app.inject({ method: 'GET', url: '/api/auth/me', cookies: token ? { [NOME_COOKIE_SESSAO]: token } : {} });

describe('auth', () => {
  it('login abre sessão opaca em cookie httpOnly SameSite=Strict; me e logout funcionam', async () => {
    const r = await login('Douglas@Exemplo.com ', SENHA);
    expect(r.statusCode).toBe(200);
    expect(r.json().usuario).toMatchObject({ email: 'douglas@exemplo.com', papel: 'dono' });
    const cookie = r.cookies.find((c) => c.name === NOME_COOKIE_SESSAO)!;
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Strict', path: '/' });

    // o banco guarda só o hash do token
    const [s] = await t.db.select().from(schema.sessoes).where(eq(schema.sessoes.tokenHash, hashToken(cookie.value)));
    expect(s).toBeDefined();
    expect(JSON.stringify(s)).not.toContain(cookie.value);

    expect((await me(cookie.value)).json().usuario.nome).toBe('Douglas');

    const sair = await t.app.inject({ method: 'POST', url: '/api/auth/logout', headers: csrf, cookies: { [NOME_COOKIE_SESSAO]: cookie.value } });
    expect(sair.statusCode).toBe(204);
    // cookie antigo não vale mais
    expect((await me(cookie.value)).statusCode).toBe(401);
  });

  it('senha errada e e-mail inexistente recebem a mesma resposta', async () => {
    const a = await login('douglas@exemplo.com', 'errada');
    const b = await login('ninguem@exemplo.com', 'errada');
    expect(a.statusCode).toBe(401);
    expect(a.json()).toEqual(b.json());
    expect(a.json().codigo).toBe('credenciais_invalidas');
  });

  it('me sem sessão é 401', async () => {
    const r = await me();
    expect(r.statusCode).toBe(401);
    expect(r.json().codigo).toBe('nao_autenticado');
  });

  it('usuário desativado perde a sessão', async () => {
    const token = (await login('douglas@exemplo.com', SENHA)).cookies[0]!.value;
    await t.db.update(schema.usuarios).set({ desativadoEm: new Date() });
    expect((await me(token)).statusCode).toBe(401);
    await t.db.update(schema.usuarios).set({ desativadoEm: null });
  });

  it('mutação sem o cabeçalho anti-CSRF é 403', async () => {
    const r = await login('douglas@exemplo.com', SENHA, {});
    expect(r.statusCode).toBe(403);
    expect(r.json().codigo).toBe('csrf');
  });

  it('corpo inválido é 400 com os campos', async () => {
    const r = await login('nao-e-email', '');
    expect(r.statusCode).toBe(400);
    expect(Object.keys(r.json().campos)).toEqual(['email', 'senha']);
  });
});

describe('rate limit por IP', () => {
  it('passa do limite e recebe 429 no formato único', async () => {
    const p = await preparar({ limitePorMinuto: 3 });
    const leitor = { 'x-forwarded-for': '203.0.113.7' };
    try {
      const codigos = [];
      for (let i = 0; i < 4; i++) codigos.push((await p.app.inject({ method: 'GET', url: '/api/public/cidades', headers: leitor })).statusCode);
      expect(codigos).toEqual([200, 200, 200, 429]);
      const r = await p.app.inject({ method: 'GET', url: '/api/public/cidades', headers: leitor });
      expect(r.json()).toMatchObject({ codigo: 'limite_requisicoes' });
      // o portal (rede interna, sem X-Forwarded-For) não divide o limite dos leitores
      for (let i = 0; i < 5; i++) expect((await p.app.inject({ method: 'GET', url: '/api/public/cidades' })).statusCode).toBe(200);
      // healthcheck fica fora do limite
      expect((await p.app.inject({ method: 'GET', url: '/api/saude' })).statusCode).toBe(200);
    } finally {
      await p.fechar();
    }
  });

  it('login tem limite próprio de 10 tentativas', async () => {
    const p = await preparar();
    try {
      let ultimo = 0;
      for (let i = 0; i < 11; i++) ultimo = (await p.app.inject({ method: 'POST', url: '/api/auth/login', headers: csrf, payload: { email: 'x@y.com', senha: 'z' } })).statusCode;
      expect(ultimo).toBe(429);
    } finally {
      await p.fechar();
    }
  });
});
