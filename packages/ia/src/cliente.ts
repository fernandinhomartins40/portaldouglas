/**
 * Cliente HTTP do gateway fusai (compatível com a API da OpenAI) e de um provedor de voz
 * no mesmo formato. Timeout, uma nova tentativa em falha passageira e erro com mensagem pronta.
 */

export type TipoErroIa = 'nao_configurado' | 'indisponivel' | 'recusado' | 'resposta_invalida';

export class ErroIa extends Error {
  constructor(
    readonly tipo: TipoErroIa,
    mensagem: string,
    /** Detalhe técnico para o log (nunca vai para a tela). */
    readonly detalhe?: string,
  ) {
    super(mensagem);
    this.name = 'ErroIa';
  }
}

export interface ConexaoIa {
  /** Ex.: https://api.fusai.com.br/v1 (sem barra no fim). */
  baseUrl: string;
  chave: string;
  timeoutMs?: number;
  /** Para testes. */
  fetch?: typeof fetch;
}

const PASSAGEIRO = new Set([408, 425, 429, 500, 502, 503, 504]);
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** POST com Bearer, timeout e uma nova tentativa (rede, timeout, 429 ou 5xx). */
export async function postar(conexao: ConexaoIa, caminho: string, corpo: NonNullable<RequestInit['body']>, cabecalhos: Record<string, string> = {}): Promise<Response> {
  const f = conexao.fetch ?? fetch;
  const url = `${conexao.baseUrl.replace(/\/+$/, '')}${caminho}`;
  let ultimo = '';
  for (let tentativa = 1; tentativa <= 2; tentativa++) {
    try {
      const r = await f(url, {
        method: 'POST',
        headers: { authorization: `Bearer ${conexao.chave}`, ...cabecalhos },
        body: corpo,
        signal: AbortSignal.timeout(conexao.timeoutMs ?? 60_000),
      });
      if (r.ok) return r;
      const texto = (await r.text().catch(() => '')).slice(0, 500);
      ultimo = `HTTP ${r.status}: ${texto}`;
      if (!PASSAGEIRO.has(r.status)) {
        throw new ErroIa('recusado', mensagemRecusa(r.status, texto), ultimo);
      }
    } catch (e) {
      if (e instanceof ErroIa) throw e;
      ultimo = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    }
    if (tentativa === 1) await espera(800);
  }
  throw new ErroIa('indisponivel', 'O serviço de IA não respondeu. Tente de novo em instantes.', ultimo);
}

function mensagemRecusa(status: number, corpo: string): string {
  if (status === 401) return 'A chave do serviço de IA não foi aceita. Avise o administrador.';
  if (status === 402) return 'Acabaram os créditos do serviço de IA. Avise o administrador.';
  if (status === 403 && corpo.includes('model_not_allowed')) return 'O modelo de IA configurado não está liberado. Avise o administrador.';
  if (status === 413) return 'O arquivo é grande demais para o serviço de IA.';
  return 'O serviço de IA recusou o pedido. Tente de novo ou avise o administrador.';
}

export type Mensagem = { role: 'system' | 'user' | 'assistant'; content: string };

/** Chat completions; devolve o texto da primeira resposta. */
export async function conversar(
  conexao: ConexaoIa & { modelo: string },
  mensagens: Mensagem[],
  opcoes: { json?: boolean; temperatura?: number; maxTokens?: number } = {},
): Promise<string> {
  const corpo = {
    model: conexao.modelo,
    messages: mensagens,
    temperature: opcoes.temperatura ?? 0.3,
    max_tokens: opcoes.maxTokens ?? 3000,
    ...(opcoes.json ? { response_format: { type: 'json_object' } } : {}),
  };
  const r = await postar(conexao, '/chat/completions', JSON.stringify(corpo), { 'content-type': 'application/json' });
  const dados = (await r.json().catch(() => null)) as { choices?: { message?: { content?: unknown } }[] } | null;
  const conteudo = dados?.choices?.[0]?.message?.content;
  if (typeof conteudo !== 'string' || !conteudo.trim()) {
    throw new ErroIa('resposta_invalida', 'A IA devolveu uma resposta vazia. Tente de novo.', JSON.stringify(dados)?.slice(0, 500));
  }
  return conteudo;
}
