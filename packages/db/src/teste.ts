/**
 * Banco de teste: cria um banco novo (migrado) no Postgres de TESTE_DATABASE_URL.
 * Padrão: o Postgres do docker-compose.dev.yml (`pnpm infra:dev`).
 *
 *   const banco = await criarBancoTeste({ seed: true });
 *   afterAll(() => banco.fechar());
 */
import { conectar, migrar, type BancoDados } from './cliente.js';
import { semear } from './seed.js';

export const URL_TESTE_PADRAO = 'postgres://pd:pd@localhost:5442/postgres';

export interface BancoTeste {
  db: BancoDados;
  /** Fecha a conexão e apaga o banco. */
  fechar: () => Promise<void>;
}

export async function criarBancoTeste(opcoes: { seed?: boolean } = {}): Promise<BancoTeste> {
  const url = process.env.TESTE_DATABASE_URL ?? URL_TESTE_PADRAO;
  const nome = `teste_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const admin = conectar(url, { max: 1 });
  await admin.sql.unsafe(`create database ${nome}`);
  const alvo = new URL(url);
  alvo.pathname = `/${nome}`;
  const conexao = conectar(alvo.toString(), { max: 4 });
  await migrar(conexao);
  if (opcoes.seed) await semear(conexao.db);
  return {
    db: conexao.db,
    fechar: async () => {
      await conexao.fechar();
      await admin.sql.unsafe(`drop database if exists ${nome} with (force)`);
      await admin.fechar();
    },
  };
}
