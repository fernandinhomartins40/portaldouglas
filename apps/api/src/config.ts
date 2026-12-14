export interface Config {
  ambiente: string;
  host: string;
  porta: number;
  nivelLog: string;
  /** Cookie de sessão com Secure (produção, atrás de HTTPS). */
  cookieSeguro: boolean;
  /** Se definida, mutações com cabeçalho Origin diferente são recusadas. */
  origemApp: string | null;
  /** Requisições por minuto por IP. */
  limitePorMinuto: number;
  /** Pasta servida pelo nginx em /midia/ (artes dos anúncios em MIDIA_DIR/anuncios/). */
  midiaDir: string;
  /** Cobrança pelo Asaas: desligada (null) sem ASAAS_API_KEY e ASAAS_WEBHOOK_TOKEN. */
  asaas: { apiKey: string; baseUrl: string; webhookToken: string } | null;
}

export function lerConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const ambiente = env.NODE_ENV ?? 'development';
  return {
    ambiente,
    host: env.HOST ?? '0.0.0.0',
    porta: Number(env.PORT ?? 3000),
    nivelLog: env.LOG_LEVEL ?? (ambiente === 'test' ? 'silent' : 'info'),
    cookieSeguro: (env.COOKIE_SEGURO ?? (ambiente === 'production' ? 'true' : 'false')) === 'true',
    origemApp: env.ORIGEM_APP || null,
    limitePorMinuto: Number(env.LIMITE_POR_MINUTO ?? 300),
    midiaDir: env.MIDIA_DIR || './midia',
    asaas:
      env.ASAAS_API_KEY && env.ASAAS_WEBHOOK_TOKEN
        ? {
            apiKey: env.ASAAS_API_KEY,
            baseUrl: (env.ASAAS_BASE_URL || 'https://api-sandbox.asaas.com/v3').replace(/\/+$/, ''),
            webhookToken: env.ASAAS_WEBHOOK_TOKEN,
          }
        : null,
  };
}
