/** Formato único de erro da API: `{ erro, codigo, campos? }`, com mensagem pronta para a tela. */
import { z } from 'zod';

export const CODIGOS_ERRO = {
  validacao: 400,
  nao_autenticado: 401,
  credenciais_invalidas: 401,
  sem_permissao: 403,
  csrf: 403,
  nao_encontrado: 404,
  limite_requisicoes: 429,
  interno: 500,
  banco_indisponivel: 503,
} as const;

export type CodigoErro = keyof typeof CODIGOS_ERRO;

export const MENSAGENS_ERRO: Record<CodigoErro, string> = {
  validacao: 'Confira os dados enviados.',
  nao_autenticado: 'Entre na sua conta para continuar.',
  credenciais_invalidas: 'E-mail ou senha incorretos.',
  sem_permissao: 'Sua conta não tem acesso a isto.',
  csrf: 'Requisição bloqueada por segurança.',
  nao_encontrado: 'Não encontramos o que você procurou.',
  limite_requisicoes: 'Muitas tentativas. Espere um pouco e tente de novo.',
  interno: 'Algo deu errado do nosso lado. Tente de novo em instantes.',
  banco_indisponivel: 'O serviço está fora do ar por um momento. Tente de novo em instantes.',
};

export const ErroApi = z.object({
  erro: z.string(),
  codigo: z.enum(Object.keys(CODIGOS_ERRO) as [CodigoErro, ...CodigoErro[]]),
  campos: z.record(z.string()).optional(),
});
export type ErroApi = z.infer<typeof ErroApi>;

export function erroApi(codigo: CodigoErro, erro = MENSAGENS_ERRO[codigo], campos?: Record<string, string>): ErroApi {
  return { erro, codigo, ...(campos ? { campos } : {}) };
}
