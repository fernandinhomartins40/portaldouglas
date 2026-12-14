/**
 * @pd/api — `criarApp({ db })` monta o Fastify (produção e testes).
 *
 *   const app = await criarApp({ db });
 *   await app.inject({ method: 'GET', url: '/api/saude' });
 */
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance } from 'fastify';
import { sql } from 'drizzle-orm';
import type { BancoDados } from '@pd/db';
import { erroApi, HEADER_CSRF } from '@pd/shared';
import { lerConfig, type Config } from './config.js';
import { ehErroDeBanco, ErroHttp } from './erros.js';
import type { ClienteAsaas } from './rotas/anuncios-asaas.js';
import { rotasAnuncios } from './rotas/anuncios.js';
import { rotasAuth } from './rotas/auth.js';
import { rotasIa } from './rotas/ia.js';
import { rotasPublicas } from './rotas/publico.js';
import { rotasRedacao } from './rotas/redacao.js';

export { lerConfig, type Config };

const METODOS_SEGUROS = new Set(['GET', 'HEAD', 'OPTIONS']);

export async function criarApp(opcoes: { db: BancoDados; config?: Config; asaas?: ClienteAsaas }): Promise<FastifyInstance> {
  const config = opcoes.config ?? lerConfig();
  const { db } = opcoes;
  const app = Fastify({
    // Só confia no X-Forwarded-For vindo do nginx/rede interna; de fora, o IP é o da conexão.
    trustProxy: ['127.0.0.1', '::1', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16'],
    bodyLimit: 1024 * 1024,
    logger: {
      level: config.nivelLog,
      redact: { paths: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]', '*.senha'], censor: '[oculto]' },
    },
  });

  await app.register(helmet, {
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
  });
  await app.register(cookie);
  // shortcut: contador em memória (uma instância da API); com mais de uma réplica, passar `redis`.
  await app.register(rateLimit, {
    max: config.limitePorMinuto,
    timeWindow: 60_000,
    // O portal (SSR) lê a API pela rede interna, sem passar pelo nginx, que sempre põe o X-Forwarded-For:
    // todos os leitores chegariam como um IP só. A porta da API só abre em 127.0.0.1.
    allowList: (req) => !req.headers['x-forwarded-for'] && req.url.startsWith('/api/public/'),
    errorResponseBuilder: () => ({ statusCode: 429, ...erroApi('limite_requisicoes') }),
  });

  // Anti-CSRF: além do SameSite=Strict, toda mutação precisa do cabeçalho e de origem conhecida.
  app.addHook('onRequest', async (req) => {
    if (METODOS_SEGUROS.has(req.method)) return;
    // Webhooks vêm de servidor (sem cookie) e se autenticam pelo token do cabeçalho.
    if (req.url.startsWith('/api/webhooks/')) return;
    if (req.headers[HEADER_CSRF] !== '1') throw new ErroHttp('csrf');
    const origem = req.headers.origin;
    if (config.origemApp && origem && origem !== config.origemApp) throw new ErroHttp('csrf');
  });

  app.setErrorHandler((erro, req, reply) => {
    if (erro instanceof ErroHttp) return reply.status(erro.status).send(erro.corpo());
    if (erro.statusCode === 429) return reply.status(429).send(erroApi('limite_requisicoes'));
    if (erro.validation || erro.statusCode === 400 || erro.statusCode === 415)
      return reply.status(400).send(erroApi('validacao', 'A requisição não é válida.'));
    if (ehErroDeBanco(erro)) {
      req.log.error({ err: erro }, 'banco indisponível');
      return reply.status(503).send(erroApi('banco_indisponivel'));
    }
    req.log.error({ err: erro }, 'erro inesperado');
    return reply.status(500).send(erroApi('interno'));
  });
  app.setNotFoundHandler((_req, reply) => reply.status(404).send(erroApi('nao_encontrado')));

  app.get('/api/saude', { config: { rateLimit: false } }, async () => {
    try {
      await db.execute(sql`select 1`);
    } catch (_e) {
      throw new ErroHttp('banco_indisponivel');
    }
    return { ok: true };
  });
  rotasPublicas(app, db);
  rotasAuth(app, db, config);
  rotasIa(app, db);
  rotasRedacao(app, db, config);
  rotasAnuncios(app, db, config, { asaas: opcoes.asaas });
  return app;
}
