import { chave, tabelaPadrao, type TabelaMarcadores } from './marcadores.js';

// Emoji, setas, estrelas e afins (símbolos "So"), mais os modificadores que os acompanham.
/* eslint-disable no-misleading-character-class -- os modificadores de emoji entram na classe de propósito */
const DECORACAO = '[\\p{Extended_Pictographic}\\p{So}\\p{Sk}\\u200d\\ufe0f\\u20e3\\s]+';
const INICIO = new RegExp(`^${DECORACAO}`, 'u');
const FIM = new RegExp(`(?<=\\S)\\s*[\\p{Extended_Pictographic}\\p{So}\\u200d\\ufe0f\\u20e3][\\p{Extended_Pictographic}\\p{So}\\p{Sk}\\u200d\\ufe0f\\u20e3\\s]*$`, 'u');
/* eslint-enable no-misleading-character-class */

// Separadores que dividem o título em trechos; cada trecho é tratado sozinho
// ("PALMITAL | Briga entre…" vira "Palmital | Briga entre…").
const SEPARADOR = /(\s+[|–—-]\s+|[:;!?]+\s*|\.\s+)/u;
// Depois destes, a próxima palavra começa com maiúscula.
const FIM_DE_FRASE = /[|–—!?.]\s*$|^\s+-\s+$/u;

const VOGAL = /[aeiouáéíóúâêôãõàü]/iu;
// Cargo/tratamento: a palavra seguinte é nome próprio (Prefeito Maycon, Dr. Márcio).
const CARGOS = new Set(['dr', 'dra', 'prefeito', 'prefeita', 'vereador', 'vereadora', 'delegado', 'delegada', 'deputado', 'deputada', 'sargento', 'cabo', 'soldado', 'padre', 'pastor']);
const MINUSCULAS = new Set(['a', 'o', 'e', 'as', 'os', 'da', 'de', 'do', 'das', 'dos', 'em', 'no', 'na', 'nos', 'nas', 'que', 'se', 'é', 'um', 'uma', 'ao', 'aos', 'à', 'com', 'por', 'para']);

const PALAVRA = /[\p{L}\p{N}$]+(?:[-'][\p{L}\p{N}]+)*\.?/gu;

function maiusculaInicial(s: string): string {
  return s.charAt(0).toLocaleUpperCase('pt-BR') + s.slice(1);
}

function emCaixaAlta(trecho: string): boolean {
  const letras = trecho.match(/\p{L}/gu) ?? [];
  if (letras.length < 2) return false;
  const maiusculas = letras.filter((l) => l !== l.toLocaleLowerCase('pt-BR')).length;
  return maiusculas / letras.length >= 0.8;
}

function ehSigla(palavra: string, siglas: Set<string>): boolean {
  const limpa = palavra.replace(/\.$/, '');
  if (siglas.has(limpa)) return true;
  if (limpa === 'R$') return true;
  if (/^\p{Lu}{1,4}[- ]?\d+$/u.test(limpa)) return true; // BR-277, PR-466
  // Só consoantes em maiúscula, curta: PM, PC, CNH, BB, T.
  return /^\p{Lu}{1,5}$/u.test(limpa) && !VOGAL.test(limpa);
}

function converterTrecho(trecho: string, aposFimDeFrase: boolean, t: TabelaMarcadores): string {
  const siglas = new Set(t.siglas);
  let primeira = aposFimDeFrase;
  let cargoAntes = false;
  let saida = trecho.replace(PALAVRA, (original) => {
    const minuscula = original.toLocaleLowerCase('pt-BR');
    const base = minuscula.replace(/\.$/, '');
    let p = base !== 'dr' && base !== 'dra' && ehSigla(original, siglas) ? original : minuscula;
    if (primeira || base === 'dr' || base === 'dra' || (cargoAntes && !MINUSCULAS.has(base))) p = maiusculaInicial(p);
    cargoAntes = CARGOS.has(base.toLowerCase());
    primeira = false;
    return p;
  });
  // Cidades e outros nomes próprios, do mais longo ao mais curto ("Laranjeiras do Sul" antes de "Laranjal").
  const nomes = [...Object.values(t.cidades).map((c) => c.nome), ...t.nomesProprios].sort((a, b) => b.length - a.length);
  for (const nome of nomes) {
    const escapado = nome.toLocaleLowerCase('pt-BR').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    saida = saida.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapado}(?![\\p{L}\\p{N}])`, 'giu'), (achado) =>
      chave(achado) === chave(nome) ? nome : achado,
    );
  }
  // Nome do falecido: "se despede de maria fryder, aos 92" → "Maria Fryder".
  saida = saida.replace(/((?:despede de|falecimento de)\s+)([^,;:]+)/giu, (_, antes: string, nome: string) =>
    antes + nome.replace(PALAVRA, (w) => (MINUSCULAS.has(w) ? w : maiusculaInicial(w))),
  );
  return saida;
}

/**
 * Título para exibição: sem emoji/símbolo de enfeite nas pontas e sem CAIXA ALTA
 * (preserva siglas, rodovias, R$ e nomes das cidades). Título já em caixa normal fica como está.
 * shortcut: nomes de pessoas em CAIXA ALTA viram minúsculas (só a palavra depois de cargo/Dr. volta
 * maiúscula); se incomodar, usar uma lista de nomes ou a IA da redação.
 */
export function normalizarTitulo(bruto: string, t = tabelaPadrao): string {
  const limpo = bruto.replace(INICIO, '').replace(FIM, '').replace(/\s+/gu, ' ').trim();
  const partes = limpo.split(SEPARADOR);
  let resultado = '';
  for (let n = 0; n < partes.length; n++) {
    const parte = partes[n] ?? '';
    if (n % 2 === 1) {
      resultado += parte; // separador
      continue;
    }
    const aposFimDeFrase = n === 0 || FIM_DE_FRASE.test(partes[n - 1] ?? '');
    resultado += emCaixaAlta(parte) ? converterTrecho(parte, aposFimDeFrase, t) : parte;
  }
  return resultado || limpo;
}
