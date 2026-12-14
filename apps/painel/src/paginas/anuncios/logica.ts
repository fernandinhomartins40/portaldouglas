/** Contas e textos da tela de anúncios (sem React, testados em logica.test.ts). */
import type { Anuncio, PeriodoEleitoral, Posicao } from './tipos';

export const reais = (centavos: number) => (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** "1.234,56", "150", "150,5" ou "R$ 80" -> centavos; null se não for um valor. */
export function centavosDe(texto: string): number | null {
  const limpo = texto.replace(/[R$\s]/g, '');
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(limpo)) return null;
  const [inteiro, frac = ''] = limpo.replace(/\./g, '').split(',');
  return Number(inteiro) * 100 + Number(frac.padEnd(2, '0'));
}

/** AAAA-MM-DD -> DD/MM/AAAA */
export const dataBr = (dia: string | null) => (dia ? dia.slice(0, 10).split('-').reverse().join('/') : '');

/** Dia de hoje no aparelho (AAAA-MM-DD). */
export function hoje(agora = new Date()): string {
  const d = (n: number) => String(n).padStart(2, '0');
  return `${agora.getFullYear()}-${d(agora.getMonth() + 1)}-${d(agora.getDate())}`;
}
export function somarDias(dia: string, n: number): string {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const numero = (n: number) => n.toLocaleString('pt-BR');
export const taxaCliques = (cliques: number, vis: number) =>
  vis ? `${((cliques / vis) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%` : '–';

/** Largura útil do espaço no portal (px), no computador e no celular de 360 px. */
export const ESPACOS: Record<Posicao, { computador: number; celular: number; nome: string; sugestao: string }> = {
  faixa: { computador: 1208, celular: 288, nome: 'Faixa (no meio das notícias)', sugestao: '1200 × 150 px' },
  lateral: { computador: 296, celular: 288, nome: 'Lateral (ao lado das notícias)', sugestao: '640 × 640 px' },
};

/** Tamanho em que a arte aparece: inteira, sem esticar além do original (igual ao CSS do portal). */
export function tamanhoNoPortal(largura: number, altura: number, espaco: number): { largura: number; altura: number; reduzida: boolean } {
  if (!largura || !altura) return { largura: 0, altura: 0, reduzida: false };
  const l = Math.min(largura, espaco);
  return { largura: Math.round(l), altura: Math.round((altura * l) / largura), reduzida: l < largura };
}

export type Situacao = { texto: string; tom: 'ok' | 'aviso' | 'neutro' };

/** Como o anúncio está hoje no portal. */
export function situacao(a: Pick<Anuncio, 'ativo' | 'inicio' | 'fim' | 'tipo'>, eleitoral: PeriodoEleitoral | null, dia = hoje()): Situacao {
  if (!a.ativo) return { texto: 'Desligado', tom: 'neutro' };
  if (a.fim && a.fim < dia) return { texto: `Encerrado em ${dataBr(a.fim)}`, tom: 'neutro' };
  if (a.inicio && a.inicio > dia) return { texto: `Começa em ${dataBr(a.inicio)}`, tom: 'aviso' };
  if (eleitoral && a.tipo === 'institucional') return { texto: 'Fora do ar: período eleitoral', tom: 'aviso' };
  return { texto: a.fim ? `No ar até ${dataBr(a.fim)}` : 'No ar', tom: 'ok' };
}

/** Só dígitos; celular sem o 55 ganha o 55 (como a API guarda). */
export function whatsappParaExibir(digitos: string | null): string {
  if (!digitos) return '';
  const d = digitos.replace(/^55/, '');
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : digitos;
}

export const urlRelatorio = (anuncianteId: number, de: string, ate: string, pdf = false) =>
  `/api/anuncios/relatorio${pdf ? '.pdf' : ''}?anuncianteId=${anuncianteId}&de=${de}&ate=${ate}`;
