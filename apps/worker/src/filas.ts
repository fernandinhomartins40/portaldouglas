/**
 * Filas do worker (BullMQ sobre Redis).
 *
 * `importar-blogger`: o processador real vem de @pd/blogger. Ele só precisa cumprir
 * `ProcessadorImportarBlogger` e ser passado em `iniciarWorkers({ importarBlogger })`:
 *
 *   import { importarDoBlogger } from '@pd/blogger';
 *   iniciarWorkers({ redisUrl, db, importarBlogger: importarDoBlogger });
 *
 * Para enfileirar: `criarFilaImportarBlogger(redisUrl).add('importar', { modo: 'incremental' })`.
 * O processador deve ser idempotente (blogger_id é único em `materias`): o BullMQ tenta de novo
 * quando ele lança erro.
 */
import { Queue, Worker, type ConnectionOptions, type Job } from 'bullmq';
import type { BancoDados } from '@pd/db';

export const FILA_IMPORTAR_BLOGGER = 'importar-blogger';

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
}

export interface ContextoJob {
  db: BancoDados;
  /** Progresso de 0 a 100, visível na fila. */
  progresso: (pct: number) => Promise<void>;
  log: (msg: string) => void;
}

export type ProcessadorImportarBlogger = (dados: DadosImportarBlogger, ctx: ContextoJob) => Promise<ResumoImportacao>;

/** Enquanto @pd/blogger não existe: não importa nada e avisa no log. */
export const importarBloggerPendente: ProcessadorImportarBlogger = async (_dados, ctx) => {
  ctx.log('Processador do Blogger ainda não configurado (@pd/blogger).');
  return { lidos: 0, inseridos: 0, atualizados: 0, ignorados: 0 };
};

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

export interface OpcoesWorkers {
  redisUrl: string;
  db: BancoDados;
  importarBlogger?: ProcessadorImportarBlogger;
}

export function iniciarWorkers(opcoes: OpcoesWorkers): Worker[] {
  const processar = opcoes.importarBlogger ?? importarBloggerPendente;
  const importar = new Worker<DadosImportarBlogger, ResumoImportacao>(
    FILA_IMPORTAR_BLOGGER,
    (job: Job<DadosImportarBlogger, ResumoImportacao>) =>
      processar(job.data, {
        db: opcoes.db,
        progresso: (pct) => job.updateProgress(pct),
        log: (msg) => void job.log(msg),
      }),
    // Uma importação por vez: o feed é um só e a ordem importa.
    { connection: conexaoRedis(opcoes.redisUrl), concurrency: 1 },
  );
  return [importar];
}
