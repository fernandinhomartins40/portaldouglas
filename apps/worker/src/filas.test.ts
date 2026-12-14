import { QueueEvents } from 'bullmq';
import { afterAll, expect, it, vi } from 'vitest';
import type { BancoDados } from '@pd/db';
import {
  conexaoRedis, criarFilaCopiarMidia, criarFilaImportarBlogger, enfileirarCopias, FILA_IMPORTAR_BLOGGER,
  iniciarWorkers, type DadosImportarBlogger,
} from './filas.js';

const redisUrl = process.env.TESTE_REDIS_URL ?? 'redis://localhost:6392/1';
const fila = criarFilaImportarBlogger(redisUrl);
const eventos = new QueueEvents(FILA_IMPORTAR_BLOGGER, { connection: conexaoRedis(redisUrl) });
const filaMidia = criarFilaCopiarMidia(redisUrl);
const recebidos: DadosImportarBlogger[] = [];
const copiadas: string[] = [];
const workers = iniciarWorkers({
  redisUrl,
  db: {} as BancoDados,
  importarBlogger: async (dados) => {
    recebidos.push(dados);
    return { lidos: 2, inseridos: 1, atualizados: 1, ignorados: 0 };
  },
  copiarMidia: async ({ materiaId }) => {
    copiadas.push(materiaId);
    return { copiadas: 1, falhas: 0 };
  },
});

afterAll(async () => {
  await Promise.all(workers.map((w) => w.close()));
  await Promise.all([fila.obliterate({ force: true }), filaMidia.obliterate({ force: true })]);
  await Promise.all([fila.close(), eventos.close(), filaMidia.close()]);
});

it('a fila importar-blogger entrega o job ao processador e guarda o resumo', async () => {
  await eventos.waitUntilReady();
  const job = await fila.add('importar', { modo: 'incremental' });
  const resumo = await job.waitUntilFinished(eventos, 10_000);
  expect(recebidos).toEqual([{ modo: 'incremental' }]);
  expect(resumo).toEqual({ lidos: 2, inseridos: 1, atualizados: 1, ignorados: 0 });
});

it('a fila copiar-midia não duplica a mesma matéria', async () => {
  await enfileirarCopias(filaMidia, ['m1', 'm1']);
  // O job some ao terminar (removeOnComplete), então espera pelo processador.
  await vi.waitFor(() => expect(copiadas).toEqual(['m1']), { timeout: 10_000 });
  await new Promise((r) => setTimeout(r, 300));
  expect(copiadas).toEqual(['m1']);
});
