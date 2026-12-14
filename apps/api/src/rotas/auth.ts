/**
 * /api/auth: login, logout e me, com sessão opaca em cookie httpOnly SameSite=Strict, e o login em
 * duas etapas (TOTP), obrigatório para dono e editor: a sessão nasce "pendente" e só alcança a
 * redação depois do código do app autenticador (ou de um código de recuperação).
 */
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { schema, type BancoDados } from '@pd/db';
import { Login, NOME_COOKIE_SESSAO, temPermissao, type Papel, type Permissao, type UsuarioSessao } from '@pd/shared';
import type { Config } from '../config.js';
import { ErroHttp, validar } from '../erros.js';
import {
  abrirSessao,
  carregarSessao,
  conferirSenha,
  definirCookieSessao,
  encerrarSessao,
  limparCookieSessao,
  type SessaoCarregada,
} from '../sessoes.js';
import {
  cifrarSegredo,
  decifrarSegredo,
  gerarCodigoRecuperacao,
  gerarSegredoTotp,
  hashCodigoRecuperacao,
  QTD_CODIGOS_RECUPERACAO,
  qrSvg,
  uriTotp,
  verificarTotp,
} from '../totp.js';

const { usuarios, sessoes } = schema;

/** Além do limite geral por IP: 10 tentativas de login por IP a cada 15 min (vale também para os códigos). */
export const LIMITE_LOGIN = { max: 10, timeWindow: 15 * 60_000 };

/** Papéis que só entram com o código do app autenticador. */
export const PAPEIS_COM_2FA: readonly Papel[] = ['dono', 'editor'];

/** O que falta para a sessão valer: ativar o app autenticador, digitar o código, ou nada. */
export type EtapaPendente = 'ativar' | 'verificar' | null;
export interface RespostaSessao {
  usuario: UsuarioSessao;
  doisFatores: EtapaPendente;
}

export function etapaPendente(s: Pick<SessaoCarregada, 'usuario' | 'totpAtivado' | 'doisFatoresEm'>): EtapaPendente {
  if (s.totpAtivado) return s.doisFatoresEm ? null : 'verificar';
  return PAPEIS_COM_2FA.includes(s.usuario.papel) ? 'ativar' : null;
}

async function sessaoDoCookie(req: FastifyRequest, db: BancoDados): Promise<SessaoCarregada & { token: string }> {
  const token = req.cookies[NOME_COOKIE_SESSAO];
  const sessao = token ? await carregarSessao(db, token) : null;
  if (!sessao) throw new ErroHttp('nao_autenticado');
  return { ...sessao, token: token! };
}

/** Para as rotas do painel: sessão completa (código conferido, se o papel pede) e a permissão. */
export async function exigirPermissao(req: FastifyRequest, db: BancoDados, permissao: Permissao): Promise<UsuarioSessao> {
  const s = await sessaoDoCookie(req, db);
  if (etapaPendente(s)) throw new ErroHttp('sem_permissao', 'Confirme o código do app autenticador para continuar.');
  if (!temPermissao(s.usuario.papel, permissao)) throw new ErroHttp('sem_permissao');
  return s.usuario;
}

const CodigoTotp = z.object({ codigo: z.string().trim().regex(/^\d{6}$/, 'Digite os 6 números do app autenticador.') });
/** 6 números do app ou um código de recuperação ("ABCDE-FGHJK"). */
const CodigoVerificacao = z.object({ codigo: z.string().trim().min(6, 'Digite o código.').max(20) });

const codigoInvalido = () => new ErroHttp('validacao', 'Código incorreto ou já usado. Confira e tente de novo.', { codigo: 'Código incorreto.' });

export function rotasAuth(app: FastifyInstance, db: BancoDados, config: Config): void {
  const segredoDe = (cifrado: string | null) => (cifrado && config.chaveTotp ? decifrarSegredo(config.chaveTotp, cifrado) : null);

  /** Confere o código e grava o passo; condicional para o mesmo código não passar em duas requisições. */
  async function conferirTotp(usuarioId: string, codigo: string): Promise<boolean> {
    const [u] = await db.select().from(usuarios).where(eq(usuarios.id, usuarioId));
    const segredo = segredoDe(u?.totpSegredo ?? null);
    if (!u || !segredo) return false;
    const passo = verificarTotp(segredo, codigo, new Date(), u.totpUltimoPasso);
    if (passo === null) return false;
    const r = await db
      .update(usuarios)
      .set({ totpUltimoPasso: passo })
      .where(and(eq(usuarios.id, u.id), u.totpUltimoPasso === null ? isNull(usuarios.totpUltimoPasso) : eq(usuarios.totpUltimoPasso, u.totpUltimoPasso)))
      .returning({ id: usuarios.id });
    return r.length === 1;
  }

  const marcarVerificada = (sessaoId: string) => db.update(sessoes).set({ doisFatoresEm: new Date() }).where(eq(sessoes.id, sessaoId));

  app.post('/api/auth/login', { config: { rateLimit: LIMITE_LOGIN } }, async (req, reply): Promise<RespostaSessao> => {
    const { email, senha } = validar(Login, req.body);
    const [u] = await db.select().from(usuarios).where(eq(usuarios.email, email)).limit(1);
    // A senha é conferida sempre (mesmo tempo com ou sem conta).
    const ok = await conferirSenha(u?.senhaHash, senha);
    if (!u || !ok || u.desativadoEm) throw new ErroHttp('credenciais_invalidas');
    const { token, expiraEm } = await abrirSessao(db, u.id, { ip: req.ip, userAgent: req.headers['user-agent'] });
    definirCookieSessao(reply, config.cookieSeguro, token, expiraEm);
    const usuario = { id: u.id, nome: u.nome, email: u.email, papel: u.papel };
    return { usuario, doisFatores: etapaPendente({ usuario, totpAtivado: !!u.totpAtivadoEm, doisFatoresEm: null }) };
  });

  app.post('/api/auth/logout', async (req, reply) => {
    const token = req.cookies[NOME_COOKIE_SESSAO];
    if (token) await encerrarSessao(db, token);
    limparCookieSessao(reply, config.cookieSeguro);
    return reply.status(204).send();
  });

  app.get('/api/auth/me', async (req, reply: FastifyReply): Promise<RespostaSessao> => {
    const s = await sessaoDoCookie(req, db);
    if (s.renovadaAte) definirCookieSessao(reply, config.cookieSeguro, s.token, s.renovadaAte);
    return { usuario: s.usuario, doisFatores: etapaPendente(s) };
  });

  /** Passo 1 da ativação: segredo novo (pendente) e o QR code para o app autenticador. */
  app.post('/api/auth/2fa/iniciar', async (req) => {
    const s = await sessaoDoCookie(req, db);
    if (s.totpAtivado) throw new ErroHttp('validacao', 'O login em duas etapas já está ativo nesta conta.');
    if (!config.chaveTotp) throw new ErroHttp('interno', 'O login em duas etapas não está configurado no servidor.');
    const segredo = gerarSegredoTotp();
    await db.update(usuarios).set({ totpSegredo: cifrarSegredo(config.chaveTotp, segredo), totpUltimoPasso: null }).where(eq(usuarios.id, s.usuario.id));
    const uri = uriTotp(segredo, s.usuario.email);
    return { qrSvg: await qrSvg(uri), uri, chaveManual: segredo.replace(/(.{4})/g, '$1 ').trim() };
  });

  /** Passo 2: o primeiro código ativa; a sessão atual já fica confirmada e saem os códigos de recuperação. */
  app.post('/api/auth/2fa/ativar', { config: { rateLimit: LIMITE_LOGIN } }, async (req) => {
    const s = await sessaoDoCookie(req, db);
    const { codigo } = validar(CodigoTotp, req.body);
    if (s.totpAtivado) throw new ErroHttp('validacao', 'O login em duas etapas já está ativo nesta conta.');
    if (!(await conferirTotp(s.usuario.id, codigo))) throw codigoInvalido();
    const codigos = Array.from({ length: QTD_CODIGOS_RECUPERACAO }, gerarCodigoRecuperacao);
    await db
      .update(usuarios)
      .set({ totpAtivadoEm: new Date(), totpRecuperacao: codigos.map(hashCodigoRecuperacao) })
      .where(eq(usuarios.id, s.usuario.id));
    await marcarVerificada(s.sessaoId);
    return { codigosRecuperacao: codigos };
  });

  /** Confirma a sessão com o código do app ou com um código de recuperação (que deixa de valer). */
  app.post('/api/auth/2fa/verificar', { config: { rateLimit: LIMITE_LOGIN } }, async (req) => {
    const s = await sessaoDoCookie(req, db);
    const { codigo } = validar(CodigoVerificacao, req.body);
    if (!s.totpAtivado) throw new ErroHttp('validacao', 'Ative o login em duas etapas primeiro.');
    let ok: boolean;
    if (/^\d{6}$/.test(codigo)) ok = await conferirTotp(s.usuario.id, codigo);
    else {
      const h = hashCodigoRecuperacao(codigo);
      const r = await db
        .update(usuarios)
        .set({ totpRecuperacao: sql`array_remove(${usuarios.totpRecuperacao}, ${h})` })
        .where(and(eq(usuarios.id, s.usuario.id), sql`${h} = any(${usuarios.totpRecuperacao})`))
        .returning({ restantes: usuarios.totpRecuperacao });
      ok = r.length === 1;
    }
    if (!ok) throw codigoInvalido();
    await marcarVerificada(s.sessaoId);
    return { ok: true };
  });
}
