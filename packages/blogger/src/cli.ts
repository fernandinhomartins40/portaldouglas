import { parseArgs } from 'node:util';
import { destinoJsonl, importarNovos, importarTudo } from './importar.js';

// Uso: pnpm importar -- --limite 300 --saida ./tmp/posts.jsonl [--desde 2026-12-01T00:00:00-03:00] [--inicio 1]
const { values } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: {
    limite: { type: 'string' },
    saida: { type: 'string', default: './tmp/posts.jsonl' },
    desde: { type: 'string' },
    inicio: { type: 'string' },
  },
});

const numero = (v: string | undefined, nome: string) => {
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1) throw new Error(`--${nome} precisa ser um número inteiro positivo`);
  return n;
};
const op = { limite: numero(values.limite, 'limite'), inicio: numero(values.inicio, 'inicio') };
const destino = destinoJsonl(values.saida);
const desde = values.desde ? new Date(values.desde) : undefined;
if (desde && Number.isNaN(desde.getTime())) throw new Error('--desde precisa ser uma data ISO');

const r = desde ? await importarNovos(destino, desde, op) : await importarTudo(destino, op);
console.log(`${r.importados} posts gravados em ${values.saida}; ${r.falhas.length} falhas.`);
for (const f of r.falhas) console.log(`  falha ${f.bloggerId}: ${f.erro}`);
if (r.naoMapeados.length) {
  console.log('Marcadores sem regra (viraram tag):');
  for (const m of r.naoMapeados.slice(0, 30)) console.log(`  ${m.contagem}\t${m.marcador}`);
}
