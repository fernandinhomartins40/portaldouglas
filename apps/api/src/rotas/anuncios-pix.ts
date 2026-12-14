/**
 * Pix manual: QR Code estático no padrão BR Code do Banco Central (EMV QRCPS-MPM + arranjo Pix).
 * Manual de Padrões para Iniciação do Pix (BCB), anexo "BR Code".
 */
import { randomBytes } from 'node:crypto';

/** CRC16-CCITT (polinômio 0x1021, inicial 0xFFFF), em 4 dígitos hexadecimais maiúsculos. */
export function crc16(texto: string): string {
  let crc = 0xffff;
  for (const byte of Buffer.from(texto, 'utf8')) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

const campo = (id: string, valor: string) => `${id}${String(valor.length).padStart(2, '0')}${valor}`;

/** Sem acento e só ASCII imprimível (o BR Code não aceita outros caracteres em nome e cidade). */
export const semAcento = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\x20-\x7e]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const digitosValidos = (d: string, pesos: number[]) => {
  const dv = (n: number) => {
    const soma = pesos.slice(pesos.length - n).reduce((s, p, i) => s + p * Number(d[i]), 0);
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  const n = d.length - 2;
  return !/^(\d)\1+$/.test(d) && dv(n) === Number(d[n]) && dv(n + 1) === Number(d[n + 1]);
};
export const cpfValido = (d: string) => /^\d{11}$/.test(d) && digitosValidos(d, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
export const cnpjValido = (d: string) => /^\d{14}$/.test(d) && digitosValidos(d, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);

export type TipoChave = 'cpf' | 'cnpj' | 'email' | 'telefone' | 'aleatoria';

/** Valida e normaliza a chave Pix como o DICT guarda. null = chave inválida. */
export function normalizarChave(entrada: string): { chave: string; tipo: TipoChave } | null {
  const t = entrada.trim();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t)) return { chave: t.toLowerCase(), tipo: 'aleatoria' };
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t) && t.length <= 77) return { chave: t.toLowerCase(), tipo: 'email' };
  const d = t.replace(/\D/g, '');
  if (t.startsWith('+')) return /^55\d{10,11}$/.test(d) ? { chave: `+${d}`, tipo: 'telefone' } : null;
  if (cpfValido(d)) return { chave: d, tipo: 'cpf' };
  if (cnpjValido(d)) return { chave: d, tipo: 'cnpj' };
  // Celular escrito sem o +55: (42) 99999-9999.
  if (/^[1-9][1-9](9\d{8}|[2-5]\d{7})$/.test(d)) return { chave: `+55${d}`, tipo: 'telefone' };
  return null;
}

/** Identificador da cobrança no Pix: até 25 letras e números. */
export const novoTxid = () => `PD${randomBytes(12).toString('hex').toUpperCase().slice(0, 23)}`;

export interface DadosBrCode {
  chave: string;
  nome: string;
  cidade: string;
  valorCentavos?: number;
  txid?: string;
  descricao?: string;
}

/** Payload "Pix copia e cola" (é também o conteúdo do QR Code). */
export function gerarBrCode(d: DadosBrCode): string {
  const descricao = d.descricao ? semAcento(d.descricao).slice(0, 40) : '';
  const conta = campo('00', 'br.gov.bcb.pix') + campo('01', d.chave) + (descricao ? campo('02', descricao) : '');
  const txid = d.txid && /^[A-Za-z0-9]{1,25}$/.test(d.txid) ? d.txid : '***';
  const corpo =
    campo('00', '01') +
    campo('26', conta) +
    campo('52', '0000') +
    campo('53', '986') +
    (d.valorCentavos ? campo('54', (d.valorCentavos / 100).toFixed(2)) : '') +
    campo('58', 'BR') +
    campo('59', semAcento(d.nome).slice(0, 25) || 'RECEBEDOR') +
    campo('60', semAcento(d.cidade).slice(0, 15) || 'PALMITAL') +
    campo('62', campo('05', txid)) +
    '6304';
  return corpo + crc16(corpo);
}

/** Lê o payload de volta em { id: valor } (só o nível de cima), para conferência e testes. */
export function lerBrCode(payload: string): Record<string, string> {
  const r: Record<string, string> = {};
  for (let i = 0; i < payload.length; ) {
    const id = payload.slice(i, i + 2);
    const n = Number(payload.slice(i + 2, i + 4));
    r[id] = payload.slice(i + 4, i + 4 + n);
    i += 4 + n;
  }
  return r;
}
