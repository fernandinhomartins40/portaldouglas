/** pnpm db:seed — cidades, editorias e anúncios (idempotente). */
import { conectar } from '../cliente.js';
import { semear } from '../seed.js';
import { carregarEnv } from './ambiente.js';

carregarEnv();
const conexao = conectar(process.env.DATABASE_URL, { max: 1 });
try {
  const r = await semear(conexao.db);
  console.info(`Seed ok: ${r.cidades} cidades, ${r.editorias} editorias, ${r.anuncios} anúncios.`);
} finally {
  await conexao.fechar();
}
