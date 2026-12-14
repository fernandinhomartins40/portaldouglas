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
  /** Cifra o segredo do login em duas etapas. Em produção vem de CHAVE_TOTP (sem ela, o 2FA não ativa). */
  chaveTotp: string | null;
  /** Onde os uploads do painel são gravados (o nginx serve em /midia/). */
  midiaDir: string;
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
    chaveTotp: env.CHAVE_TOTP || (ambiente === 'production' ? null : 'chave-totp-so-para-desenvolvimento'),
    midiaDir: env.MIDIA_DIR || 'midia',
  };
}
