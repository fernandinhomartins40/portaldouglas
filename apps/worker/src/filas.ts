/**
 * Filas do worker (BullMQ sobre Redis).
 *
 * `importar-blogger`: o processador está em importar-blogger.ts e entra por
 * `iniciarWorkers({ importarBlogger })`.
 *
 * Para enfileirar: `criarFilaImportarBlogger(redisUrl).add('importar', { modo: 'incremental' })`.
 * O processador deve ser idempotente (blogger_id é único em `materias`): o BullMQ tenta de novo
 * quando ele lança erro.
 *
 * `copiar-midia`: um job por matéria (jobId `midia-<id>`, não duplica), processador em midia.ts.
 * Concorrência 1 e pausa entre downloads: anda devagar e nunca segura o espelho (fila separada).
 */
import { Queue, Worker, type ConnectionOptions, type Job } from 'bullmq';
import type { BancoDados } from '@pd/db';

export const FILA_IMPORTAR_BLOGGER = 'importar-blogger';
export const FILA_COPIAR_MIDIA = 'copiar-midia';

export interface DadosCopiarMidia {
  materiaId: string;
}

export interface ResumoCopia {
  copiadas: number;
  falhas: number;
}

export interface DadosImportarBlogger {
  /** `completo`: o feed inteiro (19 mil posts, paginado). `incremental`: só os novos/alterados. */
  modo: 'completo' | 'incremental';
  /** Opcional: começa deste ponto (ISO 8601), em vez do último importado. */
  desde?: string;
}

export interface ResumoImportacao {
  lidos: number;
  inseridos: number;
  atualizados: number;
  ignorados: number;
  /** Só no modo completo: matérias que sumiram do Blogger e saíram do ar. */
  retirados?: number;
}

export interface ContextoJob {
  db: BancoDados;
  /** Progresso de 0 a 100, visível na fila. */
  progresso: (pct: number) => Promise<void>;
  log: (msg: string) => void;
  /** Põe matérias na fila de cópia de mídia (ausente: não copia). */
  enfileirarMidia?: (materiaIds: string[]) => Promise<unknown>;
}

export type ProcessadorImportarBlogger = (dados: DadosImportarBlogger, ctx: ContextoJob) => Promise<ResumoImportacao>;
export type ProcessadorCopiarMidia = (dados: DadosCopiarMidia, ctx: ContextoJob) => Promise<ResumoCopia>;

export function conexaoRedis(redisUrl: string): ConnectionOptions {
  // maxRetriesPerRequest null: exigido pelo Worker do BullMQ.
  return { url: redisUrl, maxRetriesPerRequest: null };
}

export function criarFilaImportarBlogger(redisUrl: string): Queue<DadosImportarBlogger, ResumoImportacao> {
  return new Queue(FILA_IMPORTAR_BLOGGER, {
    connection: conexaoRedis(redisUrl),
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 30_000 },
      removeOnComplete: 100,
      removeOnFail: 500,
    },
  });
}

export function criarFilaCopiarMidia(redisUrl: string): Queue<DadosCopiarMidia, ResumoCopia> {
  return new Queue(FILA_COPIAR_MIDIA, {
    connection: conexaoRedis(redisUrl),
    defaultJobOptions: {
      attempts: 4,
      backoff: { type: 'exponential', delay: 60_000 },
      // Sem guardar o jobId para sempre: a matéria pode voltar à fila depois.
      removeOnComplete: true,
      removeOnFail: { age: 24 * 3600 },
    },
  });
}

export function enfileirarCopias(fila: Queue<DadosCopiarMidia, ResumoCopia>, materiaIds: string[]) {
  return fila.addBulk(materiaIds.map((materiaId) => ({ name: 'copiar', data: { materiaId }, opts: { jobId: `midia-${materiaId}` } })));
}

export interface OpcoesWorkers {
  redisUrl: string;
  db: BancoDados;
  importarBlogger: ProcessadorImportarBlogger;
  /** Ausente (ex.: sem MIDIA_DIR): a fila de cópia não roda. */
  copiarMidia?: ProcessadorCopiarMidia;
  enfileirarMidia?: ContextoJob['enfileirarMidia'];
}

export function iniciarWorkers(opcoes: OpcoesWorkers): Worker[] {
  const importar = new Worker<DadosImportarBlogger, ResumoImportacao>(
    FILA_IMPORTAR_BLOGGER,
    (job: Job<DadosImportarBlogger, ResumoImportacao>) =>
      opcoes.importarBlogger(job.data, {
        db: opcoes.db,
        progresso: (pct) => job.updateProgress(pct),
        log: (msg) => void job.log(msg),
        enfileirarMidia: opcoes.enfileirarMidia,
      }),
    // Uma importação por vez: o feed é um só e a ordem importa.
    { connection: conexaoRedis(opcoes.redisUrl), concurrency: 1 },
  );
  const copiar = opcoes.copiarMidia;
  if (!copiar) return [importar];
  const midia = new Worker<DadosCopiarMidia, ResumoCopia>(
    FILA_COPIAR_MIDIA,
    (job: Job<DadosCopiarMidia, ResumoCopia>) =>
      copiar(job.data, { db: opcoes.db, progresso: (pct) => job.updateProgress(pct), log: (msg) => void job.log(msg) }),
    { connection: conexaoRedis(opcoes.redisUrl), concurrency: 1 },
  );
  return [importar, midia];
}
