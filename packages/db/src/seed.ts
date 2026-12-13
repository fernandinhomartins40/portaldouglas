/** Seed idempotente: cidades e editorias. Rodar de novo atualiza nome/UF/ordem sem duplicar. */
import { sql } from 'drizzle-orm';
import type { BancoDados } from './cliente.js';
import { cidades, editorias } from './schema.js';

export const CIDADES = [
  ['palmital', 'Palmital'],
  ['laranjal', 'Laranjal'],
  ['pitanga', 'Pitanga'],
  ['guarapuava', 'Guarapuava'],
  ['santa-maria-do-oeste', 'Santa Maria do Oeste'],
  ['laranjeiras-do-sul', 'Laranjeiras do Sul'],
  ['marquinho', 'Marquinho'],
  ['goioxim', 'Goioxim'],
  ['mato-rico', 'Mato Rico'],
  ['cantagalo', 'Cantagalo'],
  ['nova-tebas', 'Nova Tebas'],
  ['campina-da-lagoa', 'Campina da Lagoa'],
  ['boa-ventura-de-sao-roque', 'Boa Ventura de São Roque'],
  ['nova-cantu', 'Nova Cantu'],
].map(([slug, nome]) => ({ slug: slug!, nome: nome!, uf: 'PR' }));

export const EDITORIAS = [
  ['plantao-policial', 'Plantão Policial'],
  ['cidades', 'Cidades'],
  ['politica', 'Política'],
  ['saude', 'Saúde'],
  ['rodovias', 'Rodovias'],
  ['esporte-e-eventos', 'Esporte e eventos'],
  ['falecimentos', 'Falecimentos'],
  ['empregos', 'Empregos'],
  ['concursos', 'Concursos'],
  ['economia', 'Economia'],
  ['geral', 'Geral'],
  ['informacao-publicitaria', 'Informação publicitária'],
].map(([slug, nome], i) => ({ slug: slug!, nome: nome!, ordem: (i + 1) * 10 }));

export async function semear(db: BancoDados): Promise<{ cidades: number; editorias: number }> {
  await db
    .insert(cidades)
    .values(CIDADES)
    .onConflictDoUpdate({ target: cidades.slug, set: { nome: sql`excluded.nome`, uf: sql`excluded.uf` } });
  await db
    .insert(editorias)
    .values(EDITORIAS)
    .onConflictDoUpdate({ target: editorias.slug, set: { nome: sql`excluded.nome`, ordem: sql`excluded.ordem` } });
  return { cidades: CIDADES.length, editorias: EDITORIAS.length };
}
