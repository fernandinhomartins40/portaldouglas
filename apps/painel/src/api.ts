/**
 * Cliente da API para o painel (contrato com os outros agentes, ver docs/AGENTES.md):
 *
 *   const lista = await api<Lista>('/api/redacao/materias?pagina=2');
 *   await api('/api/redacao/materias', { method: 'POST', body: JSON.stringify(dados) });
 *
 * Manda o cookie da sessão e o cabeçalho anti-CSRF; corpo string vira JSON. Erro sempre como
 * `ErroApi` (mensagem pronta para a tela, `codigo` e `campos` da API). O caminho pode vir com ou sem
 * o prefixo /api.
 */
import { HEADER_CSRF, MENSAGENS_ERRO, type CodigoErro } from '@pd/shared';

export class ErroApi extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly codigo: CodigoErro | 'sem_conexao',
    readonly campos: Record<string, string> = {},
  ) {
    super(message);
  }
}

export async function api<T = unknown>(caminho: string, init: RequestInit = {}): Promise<T> {
  const url = caminho.startsWith('/api/') ? caminho : `/api${caminho.startsWith('/') ? '' : '/'}${caminho}`;
  const headers = new Headers(init.headers);
  headers.set(HEADER_CSRF, '1');
  if (typeof init.body === 'string' && !headers.has('content-type')) headers.set('content-type', 'application/json');
  let r: Response;
  try {
    r = await fetch(url, { ...init, headers, credentials: 'include' });
  } catch {
    throw new ErroApi('Sem conexão com o servidor. Confira a internet e tente de novo.', 0, 'sem_conexao');
  }
  if (r.status === 204) return undefined as T;
  const corpo = (await r.json().catch(() => null)) as { erro?: string; codigo?: CodigoErro; campos?: Record<string, string> } | null;
  if (!r.ok) {
    const codigo = corpo?.codigo ?? (r.status === 404 ? 'nao_encontrado' : 'interno');
    throw new ErroApi(corpo?.erro ?? MENSAGENS_ERRO[codigo], r.status, codigo, corpo?.campos);
  }
  return corpo as T;
}
