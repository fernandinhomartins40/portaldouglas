/**
 * Login em duas etapas: TOTP RFC 6238 (SHA-1, 6 dígitos, passo de 30 s) com node:crypto, sem serviço
 * externo (mesmo desenho do fuseaprova). O segredo fica cifrado no banco (AES-256-GCM, chave derivada
 * de CHAVE_TOTP) e os códigos de recuperação só como SHA-256.
 */
import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';
import QRCode from 'qrcode';

export const PASSO_TOTP_S = 30;
const DIGITOS = 6;
/** Aceita o passo anterior e o seguinte (relógio do celular adiantado ou atrasado). */
const JANELA = 1;
export const EMISSOR_TOTP = 'Portal Douglas';
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32(bytes: Uint8Array): string {
  let bits = 0;
  let valor = 0;
  let saida = '';
  for (const b of bytes) {
    valor = (valor << 8) | b;
    bits += 8;
    while (bits >= 5) {
      saida += BASE32[(valor >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) saida += BASE32[(valor << (5 - bits)) & 31];
  return saida;
}

function deBase32(texto: string): Buffer {
  let bits = 0;
  let valor = 0;
  const out: number[] = [];
  for (const c of texto.replace(/[\s=-]/g, '').toUpperCase()) {
    const i = BASE32.indexOf(c);
    if (i < 0) throw new Error('base32 inválido');
    valor = (valor << 5) | i;
    bits += 5;
    if (bits >= 8) {
      out.push((valor >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** 160 bits em base32 (o tamanho que os apps autenticadores esperam). */
export const gerarSegredoTotp = () => base32(randomBytes(20));
const passoTotp = (agora: Date) => Math.floor(agora.getTime() / 1000 / PASSO_TOTP_S);

function codigoDoPasso(segredo: string, passo: number): string {
  const contador = Buffer.alloc(8);
  contador.writeBigUInt64BE(BigInt(passo));
  const h = createHmac('sha1', deBase32(segredo)).update(contador).digest();
  const o = h[h.length - 1]! & 0x0f;
  const bin = ((h[o]! & 0x7f) << 24) | (h[o + 1]! << 16) | (h[o + 2]! << 8) | h[o + 3]!;
  return String(bin % 10 ** DIGITOS).padStart(DIGITOS, '0');
}

export const gerarCodigoTotp = (segredo: string, agora = new Date()) => codigoDoPasso(segredo, passoTotp(agora));

const iguais = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Devolve o passo aceito (para gravar e impedir reuso) ou null. Passos até `ultimoPasso` são recusados. */
export function verificarTotp(segredo: string, codigo: string, agora: Date, ultimoPasso: number | null): number | null {
  if (!/^\d{6}$/.test(codigo)) return null;
  const atual = passoTotp(agora);
  for (let d = -JANELA; d <= JANELA; d++) {
    const passo = atual + d;
    if (ultimoPasso !== null && passo <= ultimoPasso) continue;
    if (iguais(codigoDoPasso(segredo, passo), codigo)) return passo;
  }
  return null;
}

export function uriTotp(segredo: string, conta: string): string {
  const p = new URLSearchParams({ secret: segredo, issuer: EMISSOR_TOTP, algorithm: 'SHA1', digits: String(DIGITOS), period: String(PASSO_TOTP_S) });
  return `otpauth://totp/${encodeURIComponent(`${EMISSOR_TOTP}:${conta}`)}?${p.toString()}`;
}

export const qrSvg = (texto: string) => QRCode.toString(texto, { type: 'svg', errorCorrectionLevel: 'M', margin: 2, width: 220 });

const chave = (segredoServidor: string) => Buffer.from(hkdfSync('sha256', segredoServidor, 'portal-douglas', 'totp-segredo-v1', 32));

/** "v1.<iv>.<tag>.<dados>" em base64url. */
export function cifrarSegredo(segredoServidor: string, texto: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', chave(segredoServidor), iv);
  const dados = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
  return ['v1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), dados.toString('base64url')].join('.');
}

export function decifrarSegredo(segredoServidor: string, cifrado: string): string | null {
  const [v, iv, tag, dados] = cifrado.split('.');
  if (v !== 'v1' || !iv || !tag || !dados) return null;
  try {
    const d = createDecipheriv('aes-256-gcm', chave(segredoServidor), Buffer.from(iv, 'base64url'));
    d.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([d.update(Buffer.from(dados, 'base64url')), d.final()]).toString('utf8');
  } catch {
    return null;
  }
}

const ALFABETO_RECUPERACAO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const QTD_CODIGOS_RECUPERACAO = 10;

/** "ABCDE-FGHJK" (sem 0/O/1/I). */
export function gerarCodigoRecuperacao(): string {
  let s = '';
  for (const x of randomBytes(10)) s += ALFABETO_RECUPERACAO[x % ALFABETO_RECUPERACAO.length];
  return `${s.slice(0, 5)}-${s.slice(5)}`;
}

export const hashCodigoRecuperacao = (codigo: string) =>
  createHash('sha256').update(codigo.replace(/[\s-]+/g, '').toUpperCase()).digest('hex');
