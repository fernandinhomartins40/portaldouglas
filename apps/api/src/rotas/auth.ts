/** /api/auth: login, logout e me, com sessão opaca em cookie httpOnly SameSite=Strict. */
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { schema, type BancoDados } from '@pd/db';
import { Login, NOME_COOKIE_SESSAO, type SessaoResposta } from '@pd/shared';
import type { Config } from '../config.js';
import { ErroHttp, validar } from '../erros.js';
import {
  abrirSessao,
  carregarSessao,
  conferirSenha,
  definirCookieSessao,
  encerrarSessao,
  limparCookieSessao,
} from '../sessoes.js';

/** Além do limite geral por IP: 10 tentativas de login por IP a cada 15 min. */
export const LIMITE_LOGIN = { max: 10, timeWindow: 15 * 60_000 };

export function rotasAuth(app: FastifyInstance, db: BancoDados, config: Config): void {
  app.post('/api/auth/login', { config: { rateLimit: LIMITE_LOGIN } }, async (req, reply): Promise<SessaoResposta> => {
    const { email, senha } = validar(Login, req.body);
    const [u] = await db.select().from(schema.usuarios).where(eq(schema.usuarios.email, email)).limit(1);
    // A senha é conferida sempre (mesmo tempo com ou sem conta).
    const ok = await conferirSenha(u?.senhaHash, senha);
    if (!u || !ok || u.desativadoEm) throw new ErroHttp('credenciais_invalidas');
    const { token, expiraEm } = await abrirSessao(db, u.id, { ip: req.ip, userAgent: req.headers['user-agent'] });
    definirCookieSessao(reply, config.cookieSeguro, token, expiraEm);
    return { usuario: { id: u.id, nome: u.nome, email: u.email, papel: u.papel } };
  });

  app.post('/api/auth/logout', async (req, reply) => {
    const token = req.cookies[NOME_COOKIE_SESSAO];
    if (token) await encerrarSessao(db, token);
    limparCookieSessao(reply, config.cookieSeguro);
    return reply.status(204).send();
  });

  app.get('/api/auth/me', async (req, reply): Promise<SessaoResposta> => {
    const token = req.cookies[NOME_COOKIE_SESSAO];
    const sessao = token ? await carregarSessao(db, token) : null;
    if (!sessao) throw new ErroHttp('nao_autenticado');
    if (sessao.renovadaAte) definirCookieSessao(reply, config.cookieSeguro, token!, sessao.renovadaAte);
    return { usuario: sessao.usuario };
  });
}
