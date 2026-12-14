import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { schema } from '@pd/db';
import { HEADER_CSRF, NOME_COOKIE_SESSAO } from '@pd/shared';
import { gerarHashSenha } from '../src/sessoes.js';
import { gerarCodigoTotp, PASSO_TOTP_S } from '../src/totp.js';
import { preparar } from './ajuda.js';

let t: Awaited<ReturnType<typeof preparar>>;
const SENHA = 'senha-forte-de-teste';
beforeAll(async () => {
  t = await preparar();
  const senhaHash = await gerarHashSenha(SENHA);
  await t.db.insert(schema.usuarios).values([
    { nome: 'Editora', email: 'editora@exemplo.com', papel: 'editor', senhaHash },
    { nome: 'Leitor', email: 'leitor@exemplo.com', papel: 'leitor', senhaHash },
  ]);
});
afterAll(() => t.fechar());

const csrf = { [HEADER_CSRF]: '1' };
async function entrar(email: string) {
  const r = await t.app.inject({ method: 'POST', url: '/api/auth/login', headers: csrf, payload: { email, senha: SENHA } });
  return { token: r.cookies.find((c) => c.name === NOME_COOKIE_SESSAO)!.value, corpo: r.json() };
}
const post = (url: string, token: string, payload?: object) =>
  t.app.inject({ method: 'POST', url, headers: csrf, cookies: { [NOME_COOKIE_SESSAO]: token }, ...(payload ? { payload } : {}) });
const get = (url: string, token: string) => t.app.inject({ method: 'GET', url, cookies: { [NOME_COOKIE_SESSAO]: token } });
const daqui = (passos: number) => new Date(Date.now() + passos * PASSO_TOTP_S * 1000);

describe('login em duas etapas', () => {
  it('leitor não precisa do código', async () => {
    const { corpo } = await entrar('leitor@exemplo.com');
    expect(corpo.doisFatores).toBeNull();
  });

  it('editor ativa com QR code, confirma e recebe códigos de recuperação; depois cada login pede o código', async () => {
    const { token, corpo } = await entrar('editora@exemplo.com');
    expect(corpo.doisFatores).toBe('ativar');
    // sessão pendente não alcança a redação
    expect((await get('/api/redacao/materias', token)).statusCode).toBe(403);

    const ini = (await post('/api/auth/2fa/iniciar', token)).json();
    expect(ini.qrSvg).toContain('<svg');
    expect(ini.uri).toMatch(/^otpauth:\/\/totp\/Portal%20Douglas/);
    const segredo = ini.chaveManual.replace(/\s/g, '');

    expect((await post('/api/auth/2fa/ativar', token, { codigo: '000000' })).statusCode).toBe(400);
    const ativ = await post('/api/auth/2fa/ativar', token, { codigo: gerarCodigoTotp(segredo) });
    expect(ativ.statusCode).toBe(200);
    const codigos: string[] = ativ.json().codigosRecuperacao;
    expect(codigos).toHaveLength(10);
    expect((await get('/api/auth/me', token)).json().doisFatores).toBeNull();
    expect((await get('/api/redacao/materias', token)).statusCode).toBe(200);
    // segredo guardado cifrado
    expect(JSON.stringify(await t.db.select().from(schema.usuarios))).not.toContain(segredo);

    // novo login: pede o código; o mesmo código já usado não vale de novo
    const s2 = await entrar('editora@exemplo.com');
    expect(s2.corpo.doisFatores).toBe('verificar');
    expect((await post('/api/auth/2fa/verificar', s2.token, { codigo: gerarCodigoTotp(segredo) })).statusCode).toBe(400);
    expect((await post('/api/auth/2fa/verificar', s2.token, { codigo: gerarCodigoTotp(segredo, daqui(1)) })).statusCode).toBe(200);
    expect((await get('/api/redacao/materias', s2.token)).statusCode).toBe(200);

    // código de recuperação vale uma vez
    const s3 = await entrar('editora@exemplo.com');
    expect((await post('/api/auth/2fa/verificar', s3.token, { codigo: codigos[0]!.toLowerCase() })).statusCode).toBe(200);
    const s4 = await entrar('editora@exemplo.com');
    expect((await post('/api/auth/2fa/verificar', s4.token, { codigo: codigos[0]! })).statusCode).toBe(400);
    expect((await get('/api/redacao/materias', s4.token)).statusCode).toBe(403);
  });

  it('sem sessão é 401 e não reativa o que já está ativo', async () => {
    expect((await t.app.inject({ method: 'POST', url: '/api/auth/2fa/iniciar', headers: csrf })).statusCode).toBe(401);
    const { token } = await entrar('editora@exemplo.com');
    expect((await post('/api/auth/2fa/iniciar', token)).statusCode).toBe(400);
  });
});
