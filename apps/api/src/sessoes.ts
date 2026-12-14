/**
 * Sessão opaca (padrão Fuse): token aleatório de 32 bytes no cookie httpOnly; o banco guarda só
 * o SHA-256. Expira em 30 dias, renovados no uso (no máximo uma escrita a cada 10 min).
 */
import { createHash, randomBytes } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import { and, eq, gt, isNull } from 'drizzle-orm';
import type { FastifyReply } from 'fastify';
import { schema, type BancoDados } from '@pd/db';
import { NOME_COOKIE_SESSAO, type UsuarioSessao } from '@pd/shared';

const { sessoes, usuarios } = schema;

export const VALIDADE_SESSAO_MS = 30 * 24 * 60 * 60_000;
const RENOVAR_A_CADA_MS = 10 * 60_000;

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

const ARGON2ID = 2; // Algorithm.Argon2id (const enum não atravessa isolatedModules)
export const gerarHashSenha = (senha: string) => hash(senha, { algorithm: ARGON2ID });

let hashFalso: Promise<string> | null = null;
/** Sem hash (usuário inexistente) gasta o mesmo tempo e devolve false: não revela se o e-mail existe. */
export async function conferirSenha(hashGuardado: string | null | undefined, senha: string): Promise<boolean> {
  if (!hashGuardado) {
    hashFalso ??= gerarHashSenha('senha-inexistente-para-tempo-constante');
    await verify(await hashFalso, senha).catch(() => false);
    return false;
  }
  return verify(hashGuardado, senha).catch(() => false);
}

export async function abrirSessao(
  db: BancoDados,
  usuarioId: string,
  meta: { ip?: string; userAgent?: string | undefined },
  agora = new Date(),
): Promise<{ token: string; expiraEm: Date }> {
  const token = randomBytes(32).toString('base64url');
  const expiraEm = new Date(agora.getTime() + VALIDADE_SESSAO_MS);
  await db.insert(sessoes).values({
    usuarioId,
    tokenHash: hashToken(token),
    expiraEm,
    ultimoUsoEm: agora,
    criadoEm: agora,
    ip: meta.ip ?? null,
    userAgent: meta.userAgent?.slice(0, 300) ?? null,
  });
  return { token, expiraEm };
}

export interface SessaoCarregada {
  usuario: UsuarioSessao;
  renovadaAte: Date | null;
  sessaoId: string;
  /** Código do app autenticador já conferido nesta sessão. */
  doisFatoresEm: Date | null;
  /** Login em duas etapas ativado na conta. */
  totpAtivado: boolean;
}

/** Usuário da sessão (ou null). `renovadaAte` vem preenchido quando o cookie deve ser reenviado. */
export async function carregarSessao(
  db: BancoDados,
  token: string,
  agora = new Date(),
): Promise<SessaoCarregada | null> {
  const [linha] = await db
    .select({ sessao: sessoes, usuario: usuarios })
    .from(sessoes)
    .innerJoin(usuarios, eq(usuarios.id, sessoes.usuarioId))
    .where(and(eq(sessoes.tokenHash, hashToken(token)), gt(sessoes.expiraEm, agora), isNull(usuarios.desativadoEm)))
    .limit(1);
  if (!linha) return null;
  let renovadaAte: Date | null = null;
  if (agora.getTime() - linha.sessao.ultimoUsoEm.getTime() >= RENOVAR_A_CADA_MS) {
    renovadaAte = new Date(agora.getTime() + VALIDADE_SESSAO_MS);
    await db.update(sessoes).set({ expiraEm: renovadaAte, ultimoUsoEm: agora }).where(eq(sessoes.id, linha.sessao.id));
  }
  const { id, nome, email, papel } = linha.usuario;
  return {
    usuario: { id, nome, email, papel },
    renovadaAte,
    sessaoId: linha.sessao.id,
    doisFatoresEm: linha.sessao.doisFatoresEm,
    totpAtivado: !!linha.usuario.totpAtivadoEm,
  };
}

export async function encerrarSessao(db: BancoDados, token: string): Promise<void> {
  await db.delete(sessoes).where(eq(sessoes.tokenHash, hashToken(token)));
}

export function definirCookieSessao(reply: FastifyReply, seguro: boolean, token: string, expiraEm: Date): void {
  reply.setCookie(NOME_COOKIE_SESSAO, token, { httpOnly: true, secure: seguro, sameSite: 'strict', path: '/', expires: expiraEm });
}

export function limparCookieSessao(reply: FastifyReply, seguro: boolean): void {
  reply.clearCookie(NOME_COOKIE_SESSAO, { httpOnly: true, secure: seguro, sameSite: 'strict', path: '/' });
}
