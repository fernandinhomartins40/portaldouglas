/**
 * Cliente do Asaas para cobrar anúncio por Pix (padrão do fuseaprova, só o que usamos aqui).
 * Endpoints: POST /customers · POST /payments · GET /payments/{id}/pixQrCode — header `access_token`.
 * Desligado por padrão: só existe com ASAAS_API_KEY e ASAAS_WEBHOOK_TOKEN (config.asaas).
 */

export interface ClienteAsaas {
  criarCliente(d: { name: string; cpfCnpj: string; mobilePhone?: string; externalReference: string }): Promise<{ id: string }>;
  criarCobranca(d: {
    customer: string;
    billingType: 'PIX';
    value: number;
    dueDate: string;
    description: string;
    externalReference: string;
  }): Promise<{ id: string; status: string }>;
  qrCodePix(id: string): Promise<{ encodedImage: string; payload: string }>;
}

export class ErroAsaas extends Error {}

export function criarClienteAsaasHttp(o: { baseUrl: string; apiKey: string }): ClienteAsaas {
  async function chamar<T>(metodo: 'GET' | 'POST', caminho: string, corpo?: unknown): Promise<T> {
    const resp = await fetch(`${o.baseUrl}${caminho}`, {
      method: metodo,
      headers: { access_token: o.apiKey, 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'PortalDouglas/1.0' },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      signal: AbortSignal.timeout(15_000),
    }).catch((e: Error) => {
      throw new ErroAsaas(`Falha de rede no Asaas: ${e.message}`);
    });
    // Não propaga o corpo (pode ter dados pessoais): só o status.
    if (!resp.ok) throw new ErroAsaas(`Asaas respondeu ${resp.status} em ${caminho}.`);
    return (await resp.json()) as T;
  }
  return {
    criarCliente: (d) => chamar('POST', '/customers', d),
    criarCobranca: (d) => chamar('POST', '/payments', d),
    qrCodePix: (id) => chamar('GET', `/payments/${encodeURIComponent(id)}/pixQrCode`),
  };
}

/** Asaas em memória para os testes. */
export function criarAsaasFalso() {
  let n = 0;
  const cobrancas = new Map<string, { value: number; externalReference: string }>();
  const falso: ClienteAsaas & { cobrancas: typeof cobrancas } = {
    cobrancas,
    async criarCliente() {
      return { id: `cus_${++n}` };
    },
    async criarCobranca(d) {
      const id = `pay_${++n}`;
      cobrancas.set(id, { value: d.value, externalReference: d.externalReference });
      return { id, status: 'PENDING' };
    },
    async qrCodePix(id) {
      return { encodedImage: '', payload: `00020126-falso-${id}` };
    },
  };
  return falso;
}

/** Eventos que confirmam o pagamento; os outros não mudam nada aqui. */
export const EVENTOS_PAGO = new Set(['PAYMENT_RECEIVED', 'PAYMENT_CONFIRMED']);
export const EVENTOS_CANCELADO = new Set(['PAYMENT_DELETED', 'PAYMENT_REFUNDED', 'PAYMENT_CHARGEBACK_REQUESTED']);
export const referenciaCobranca = (id: string) => `portaldouglas:anuncio-cobranca:${id}`;
