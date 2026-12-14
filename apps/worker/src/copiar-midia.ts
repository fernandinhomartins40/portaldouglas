/**
 * `node dist/copiar-midia.js`: põe na fila de cópia toda matéria com imagem ainda no Google e mostra o progresso.
 * Quem copia é o worker (precisa estar no ar com MIDIA_DIR). Retomável: rodar de novo só enfileira o que falta.
 * Ctrl+C só para de acompanhar; a fila continua.
 */
import { sql } from 'drizzle-orm';
import { conectar, materias } from '@pd/db';
import { criarFilaCopiarMidia, enfileirarCopias } from './filas.js';
import { EXTERNA_SQL } from './midia.js';

const redisUrl = process.env.REDIS_URL;
if (!redisUrl) throw new Error('REDIS_URL não definida.');

const fila = criarFilaCopiarMidia(redisUrl);
const conexao = conectar(process.env.DATABASE_URL);
const pendentes = sql`(${materias.capaUrl} ~ ${EXTERNA_SQL} or ${materias.corpoHtml} ~ ${`<img[^>]*src="https?://[^"]*${EXTERNA_SQL}`})`;
try {
  const ids = await conexao.db
    .select({ id: materias.id })
    .from(materias)
    .where(pendentes)
    .orderBy(sql`${materias.publicadaEm} desc nulls last`); // Mais recentes primeiro: são as mais lidas.
  for (let i = 0; i < ids.length; i += 1000) await enfileirarCopias(fila, ids.slice(i, i + 1000).map((l) => l.id));
  console.info(`${ids.length} matérias com imagem no Google postas na fila.`);
  const inicio = Date.now();
  for (;;) {
    const c = await fila.getJobCounts('waiting', 'active', 'delayed', 'failed');
    const faltam = await conexao.db.$count(materias, pendentes);
    const feitas = ids.length - faltam;
    const ritmo = feitas / ((Date.now() - inicio) / 60_000 || 1);
    console.info(
      `${new Date().toLocaleTimeString('pt-BR')}  faltam ${faltam} matérias  ·  fila: ${c.waiting} esperando, ${c.active} copiando, ` +
        `${c.delayed} para tentar de novo, ${c.failed} falharam  ·  ${ritmo.toFixed(1)}/min`,
    );
    if (!c.waiting && !c.active && !c.delayed) break;
    await new Promise((r) => setTimeout(r, 15_000));
  }
  console.info('Fila vazia. O que sobrou no Google é imagem que não existe mais lá (fica a URL original).');
} finally {
  await Promise.all([fila.close(), conexao.fechar()]);
}
