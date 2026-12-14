/** Worker: `node dist/index.js` (produção) ou `pnpm --filter @pd/worker dev`. */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { conectar } from '@pd/db';
import { criarFilaCopiarMidia, criarFilaImportarBlogger, enfileirarCopias, iniciarWorkers } from './filas.js';
import { criarImportadorBlogger } from './importar-blogger.js';
import { criarCopiadorMidia } from './midia.js';

const env = fileURLToPath(new URL('../../../.env', import.meta.url));
if (existsSync(env)) process.loadEnvFile(env);

const redisUrl = process.env.REDIS_URL;
if (!redisUrl) throw new Error('REDIS_URL não definida (veja .env.example).');
const conexao = conectar(process.env.DATABASE_URL);
// Sem MIDIA_DIR (ex.: dev), as imagens ficam no Google.
const midiaDir = process.env.MIDIA_DIR;
if (!midiaDir) console.warn('MIDIA_DIR não definida: cópia de imagens desligada.');
const filaMidia = criarFilaCopiarMidia(redisUrl);
const workers = iniciarWorkers({
  redisUrl,
  db: conexao.db,
  importarBlogger: criarImportadorBlogger(),
  ...(midiaDir && {
    copiarMidia: criarCopiadorMidia({ dir: midiaDir }),
    enfileirarMidia: (ids: string[]) => enfileirarCopias(filaMidia, ids),
  }),
});

// Espelho do Blogger: com o banco vazio traz tudo; depois, só o que mudou.
const fila = criarFilaImportarBlogger(redisUrl);
await fila.upsertJobScheduler('espelho-blogger', { every: 3 * 60_000 }, { name: 'importar', data: { modo: 'incremental' } });
// Conferência diária do blog inteiro: pega edições antigas e tira do ar o que foi apagado no Blogger.
await fila.upsertJobScheduler(
  'conferencia-blogger',
  { pattern: '30 4 * * *', tz: 'America/Sao_Paulo' },
  { name: 'importar', data: { modo: 'completo' } },
);

for (const w of workers) w.on('failed', (job, e) => console.error(`[${w.name}] job ${job?.id} falhou: ${e.message}`));
console.info(`Worker no ar: ${workers.map((w) => w.name).join(', ')}.`);

const encerrar = async () => {
  await Promise.all([...workers.map((w) => w.close()), fila.close(), filaMidia.close()]);
  await conexao.fechar();
  process.exit(0);
};
process.on('SIGTERM', () => void encerrar());
process.on('SIGINT', () => void encerrar());
