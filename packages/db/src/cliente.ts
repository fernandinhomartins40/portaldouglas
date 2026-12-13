/**
 * Cliente Postgres 16 (postgres.js + Drizzle). Usado pela API, worker e importador.
 *
 *   import { conectar, schema } from '@pd/db';
 *   const { db, fechar } = conectar(process.env.DATABASE_URL);
 */
import { fileURLToPath } from 'node:url';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import * as schema from './schema.js';

export { schema };
export type BancoDados = PostgresJsDatabase<typeof schema>;

export interface Conexao {
  db: BancoDados;
  sql: postgres.Sql;
  fechar: () => Promise<void>;
}

/** Pasta das migrações SQL geradas pelo drizzle-kit (vale para src/ e dist/). */
export const PASTA_MIGRACOES = fileURLToPath(new URL('../drizzle', import.meta.url));

export function conectar(url = process.env.DATABASE_URL, opcoes: { max?: number } = {}): Conexao {
  if (!url) throw new Error('DATABASE_URL não definida (veja .env.example).');
  const sql = postgres(url, {
    max: opcoes.max ?? 10,
    onnotice: () => {},
    connection: { TimeZone: 'UTC' },
  });
  return { db: drizzle(sql, { schema }), sql, fechar: () => sql.end({ timeout: 5 }) };
}

export async function migrar(conexao: Conexao): Promise<void> {
  await migrate(conexao.db, { migrationsFolder: PASTA_MIGRACOES });
}
