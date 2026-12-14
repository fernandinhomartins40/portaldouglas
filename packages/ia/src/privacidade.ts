/**
 * Tira do texto público o que não depende da IA para achar: telefone, CPF e placa de carro.
 * Roda antes (o modelo nem vê o dado) e depois (rede de segurança) da IA.
 */

export type DadoPessoal = 'telefone' | 'CPF' | 'placa';

// Ordem importa: CPF formatado antes do telefone (que pegaria os dígitos soltos).
const REGRAS: [DadoPessoal, RegExp, string][] = [
  ['CPF', /(?<![\d.])\d{3}\.\d{3}\.\d{3}-?\d{2}(?![\d])/g, '[CPF retirado]'],
  // Com separador: (42) 99999-8888, 42 9 9999.8888, +55 42 3658-1234, 99999-8888
  [
    'telefone',
    /(?<![\d\w])(?:\+?55[\s.-]?)?(?:\(?0?\d{2}\)?[\s.-]?)?(?:9[\s.]?)?\d{4}[\s.-]\d{4}(?![\d])/g,
    '[telefone retirado]',
  ],
  // Grudado: 42999998888, 5542999998888, 4236581234 (10 a 13 dígitos; 11 soltos também pode ser CPF)
  ['telefone', /(?<![\d\w.,])(?:\+?55)?\d{2}9?\d{8}(?![\d\w])/g, '[telefone retirado]'],
  // Placa antiga (ABC-1234) e Mercosul (ABC1D23)
  ['placa', /(?<![\p{L}\d])[A-Z]{3}[\s-]?\d[A-Z\d]\d{2}(?![\p{L}\d])/gu, '[placa retirada]'],
];

export function tirarDadosPessoais(texto: string): { texto: string; retirados: DadoPessoal[] } {
  const retirados: DadoPessoal[] = [];
  let saida = texto;
  for (const [tipo, re, troca] of REGRAS) {
    saida = saida.replace(re, () => (retirados.push(tipo), troca));
  }
  return { texto: saida, retirados };
}

/** "Tiramos do texto: 2 telefones e 1 placa." */
export function avisoDeRetirados(retirados: DadoPessoal[]): string | null {
  if (!retirados.length) return null;
  const nomes: Record<DadoPessoal, [string, string]> = { telefone: ['telefone', 'telefones'], CPF: ['CPF', 'CPFs'], placa: ['placa', 'placas'] };
  const partes = (Object.keys(nomes) as DadoPessoal[])
    .map((t) => [t, retirados.filter((r) => r === t).length] as const)
    .filter(([, n]) => n > 0)
    .map(([t, n]) => `${n} ${nomes[t][n > 1 ? 1 : 0]}`);
  const lista = partes.length > 1 ? `${partes.slice(0, -1).join(', ')} e ${partes.at(-1)}` : partes[0];
  return `Tiramos do texto público: ${lista}. Confira se a matéria ficou certa.`;
}
