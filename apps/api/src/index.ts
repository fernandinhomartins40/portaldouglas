/** Servidor da API: `node dist/index.js` (produção) ou `pnpm --filter @pd/api dev`. */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { conectar } from '@pd/db';
import { criarApp, lerConfig } from './app.js';

const env = fileURLToPath(new URL('../../../.env', import.meta.url));
if (existsSync(env)) process.loadEnvFile(env);

const config = lerConfig();
const conexao = conectar(process.env.DATABASE_URL);
const app = await criarApp({ db: conexao.db, config });

const encerrar = async (sinal: string) => {
  app.log.info({ sinal }, 'encerrando');
  await app.close();
  await conexao.fechar();
  process.exit(0);
};
process.on('SIGTERM', () => void encerrar('SIGTERM'));
process.on('SIGINT', () => void encerrar('SIGINT'));

await app.listen({ host: config.host, port: config.porta });
