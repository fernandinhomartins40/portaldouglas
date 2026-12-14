/** Configuração da IA lida do ambiente. Sem a variável, a função fica desligada (a API responde 503). */
import type { ConexaoIa } from './cliente.js';
import type { ConexaoVoz } from './voz.js';

export interface ConfigIa {
  /** Chat (fusai). */
  chat: (ConexaoIa & { modelo: string }) | null;
  /** Transcrição e fala (provedor no formato da OpenAI). */
  voz: ConexaoVoz | null;
}

export function lerConfigIa(env: NodeJS.ProcessEnv = process.env): ConfigIa {
  const chat =
    env.FUSAI_BASE_URL && env.FUSAI_API_KEY
      ? { baseUrl: env.FUSAI_BASE_URL, chave: env.FUSAI_API_KEY, modelo: env.FUSAI_MODELO || 'fuse/deepseek-chat' }
      : null;
  const voz =
    env.IA_VOZ_BASE_URL && env.IA_VOZ_CHAVE
      ? {
          baseUrl: env.IA_VOZ_BASE_URL,
          chave: env.IA_VOZ_CHAVE,
          modeloTranscricao: env.IA_VOZ_MODELO_TRANSCRICAO || 'whisper-1',
          modeloFala: env.IA_VOZ_MODELO_FALA || 'gpt-4o-mini-tts',
          voz: env.IA_VOZ_VOZ || 'onyx',
        }
      : null;
  return { chat, voz };
}
