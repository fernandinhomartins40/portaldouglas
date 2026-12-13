/** `node dist/importar.js [completo|incremental]`: põe a importação do Blogger na fila e espera terminar. */
import { QueueEvents } from 'bullmq';
import { conectar, materias } from '@pd/db';
import { conexaoRedis, criarFilaImportarBlogger, FILA_IMPORTAR_BLOGGER } from './filas.js';

const modo = process.argv[2] ?? 'completo';
if (modo !== 'completo' && modo !== 'incremental') throw new Error('Use: completo ou incremental.');
const redisUrl = process.env.REDIS_URL;
if (!redisUrl) throw new Error('REDIS_URL não definida.');

const fila = criarFilaImportarBlogger(redisUrl);
const eventos = new QueueEvents(FILA_IMPORTAR_BLOGGER, { connection: conexaoRedis(redisUrl) });
const conexao = conectar(process.env.DATABASE_URL);
try {
  await eventos.waitUntilReady();
  const job = await fila.add('importar', { modo });
  const r = await job.waitUntilFinished(eventos, 40 * 60_000);
  console.info(`Lidas ${r.lidos}, novas ${r.inseridos}, atualizadas ${r.atualizados}, sem mudança ${r.ignorados}.`);
  console.info(`Total no portal: ${await conexao.db.$count(materias)} matérias.`);
} finally {
  await Promise.all([eventos.close(), fila.close(), conexao.fechar()]);
}
