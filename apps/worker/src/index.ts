/** Worker: `node dist/index.js` (produção) ou `pnpm --filter @pd/worker dev`. */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { conectar } from '@pd/db';
import { criarFilaImportarBlogger, iniciarWorkers } from './filas.js';
import { criarImportadorBlogger } from './importar-blogger.js';

const env = fileURLToPath(new URL('../../../.env', import.meta.url));
if (existsSync(env)) process.loadEnvFile(env);

const redisUrl = process.env.REDIS_URL;
if (!redisUrl) throw new Error('REDIS_URL não definida (veja .env.example).');
const conexao = conectar(process.env.DATABASE_URL);
const workers = iniciarWorkers({ redisUrl, db: conexao.db, importarBlogger: criarImportadorBlogger() });

// Espelho do Blogger: com o banco vazio traz tudo; depois, só o que mudou.
const fila = criarFilaImportarBlogger(redisUrl);
await fila.upsertJobScheduler('espelho-blogger', { every: 3 * 60_000 }, { name: 'importar', data: { modo: 'incremental' } });

for (const w of workers) w.on('failed', (job, e) => console.error(`[${w.name}] job ${job?.id} falhou: ${e.message}`));
console.info(`Worker no ar: ${workers.map((w) => w.name).join(', ')}.`);

const encerrar = async () => {
  await Promise.all([...workers.map((w) => w.close()), fila.close()]);
  await conexao.fechar();
  process.exit(0);
};
process.on('SIGTERM', () => void encerrar());
process.on('SIGINT', () => void encerrar());
