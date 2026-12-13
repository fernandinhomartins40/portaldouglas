import type { ZodError } from 'zod';
import { CODIGOS_ERRO, erroApi, MENSAGENS_ERRO, type CodigoErro, type ErroApi } from '@pd/shared';

export class ErroHttp extends Error {
  readonly status: number;
  constructor(
    readonly codigo: CodigoErro,
    mensagem = MENSAGENS_ERRO[codigo],
    readonly campos?: Record<string, string>,
  ) {
    super(mensagem);
    this.status = CODIGOS_ERRO[codigo];
  }
  corpo(): ErroApi {
    return erroApi(this.codigo, this.message, this.campos);
  }
}

export function erroDeValidacao(e: ZodError): ErroHttp {
  const campos: Record<string, string> = {};
  for (const i of e.issues) campos[i.path.join('.') || '_'] ??= i.message;
  return new ErroHttp('validacao', undefined, campos);
}

/** Valida com Zod; falha vira 400 `validacao` com os campos. */
export function validar<T>(schema: { safeParse(v: unknown): { success: true; data: T } | { success: false; error: ZodError } }, valor: unknown): T {
  const r = schema.safeParse(valor);
  if (!r.success) throw erroDeValidacao(r.error);
  return r.data;
}

/** Postgres fora do ar ou derrubando conexões. */
export function ehErroDeBanco(e: unknown): boolean {
  const codigo = String((e as { code?: unknown })?.code ?? '');
  return ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'CONNECT_TIMEOUT', 'CONNECTION_CLOSED', 'CONNECTION_ENDED'].includes(codigo) ||
    codigo.startsWith('08') ||
    codigo.startsWith('57P');
}
