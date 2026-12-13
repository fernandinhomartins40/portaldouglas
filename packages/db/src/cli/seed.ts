/** pnpm db:seed — cidades e editorias (idempotente). */
import { conectar } from '../cliente.js';
import { semear } from '../seed.js';
import { carregarEnv } from './ambiente.js';

carregarEnv();
const conexao = conectar(process.env.DATABASE_URL, { max: 1 });
try {
  const r = await semear(conexao.db);
  console.info(`Seed ok: ${r.cidades} cidades, ${r.editorias} editorias.`);
} finally {
  await conexao.fechar();
}
