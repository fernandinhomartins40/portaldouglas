/**
 * Cópia das imagens do Google (Blogger/YouTube) para a nossa pasta de mídia.
 *
 * Arquivo: MIDIA_DIR/aaaa/mm/<hash>.<ext> (aaaa/mm da publicação, hash do conteúdo), servido em /midia/aaaa/mm/...
 * Capa: também <hash>-800.webp e <hash>-400.webp (largura máxima; imagem menor não é ampliada).
 * Cada origem copiada vira uma linha em `midias` (origem_url → url): o importador usa esse mapa
 * para não voltar a URL do Google ao regravar a matéria.
 */
import { createHash } from 'node:crypto';
import { access, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { and, eq, inArray, sql } from 'drizzle-orm';
import sharp from 'sharp';
import { materias, midias, type BancoDados } from '@pd/db';
import type { ProcessadorCopiarMidia } from './filas.js';

/** Imagem hospedada no Google que vale copiar. */
export const EXTERNA = /^https?:\/\/(?:[a-z0-9-]+\.)*(?:googleusercontent\.com|bp\.blogspot\.com|ytimg\.com|img\.youtube\.com)\//i;
/** O mesmo, em SQL (regex do Postgres), para achar matérias com imagem ainda no Google. */
export const EXTERNA_SQL = String.raw`(googleusercontent\.com|bp\.blogspot\.com|ytimg\.com|img\.youtube\.com)/`;

export const LARGURAS_CAPA = [800, 400] as const;
const MAX_BYTES = 25 * 1024 * 1024;
const EXTENSOES: Record<string, string> = { jpeg: 'jpg', png: 'png', gif: 'gif', webp: 'webp', avif: 'avif' };

const esc = (url: string) => url.replace(/&/g, '&amp;');

/** URLs de <img src> do HTML (como o importador grava: & vira &amp;). */
export function imagensDoCorpo(html: string): string[] {
  return [...new Set([...html.matchAll(/<img\b[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1]!.replace(/&amp;/g, '&')))];
}

/** Troca as URLs mapeadas no HTML e na capa. */
export function aplicarMapa<T extends { capaUrl: string | null; corpoHtml: string }>(m: T, mapa: Map<string, string>): T {
  let corpoHtml = m.corpoHtml;
  for (const [origem, local] of mapa) corpoHtml = corpoHtml.replaceAll(`"${esc(origem)}"`, `"${local}"`);
  return { ...m, capaUrl: (m.capaUrl && mapa.get(m.capaUrl)) ?? m.capaUrl, corpoHtml };
}

/** origem_url → url local das que já foram copiadas. */
export async function mapaCopiadas(db: BancoDados, urls: string[]): Promise<Map<string, string>> {
  const externas = [...new Set(urls.filter((u) => EXTERNA.test(u)))];
  if (!externas.length) return new Map();
  const linhas = await db
    .select({ origem: midias.origemUrl, url: midias.url })
    .from(midias)
    .where(inArray(midias.origemUrl, externas));
  return new Map(linhas.map((l) => [l.origem!, l.url]));
}

/** URL da versão reduzida da capa: /midia/2026/12/abc.jpg → /midia/2026/12/abc-800.webp */
export const urlReduzida = (url: string, largura: number) => url.replace(/\.\w+$/, `-${largura}.webp`);

export interface OpcoesMidia {
  /** Pasta raiz (MIDIA_DIR). */
  dir: string;
  /** Prefixo público. Padrão: /midia */
  prefixo?: string;
  /** Pausa entre downloads (ritmo educado com o Google). Padrão: 500 ms. */
  intervaloMs?: number;
  fetch?: typeof fetch;
  esperar?: (ms: number) => Promise<void>;
}

class FalhaPassageira extends Error {}

const existe = (p: string) => access(p).then(() => true, () => false);

async function gravar(caminho: string, dados: Buffer) {
  if (await existe(caminho)) return;
  const tmp = `${caminho}.${process.pid}.tmp`;
  await writeFile(tmp, dados);
  await rename(tmp, caminho);
}

export function criarCopiadorMidia(op: OpcoesMidia): ProcessadorCopiarMidia {
  const doFetch = op.fetch ?? fetch;
  const esperar = op.esperar ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const prefixo = op.prefixo ?? '/midia';
  const intervalo = op.intervaloMs ?? 500;
  let ultima = 0;

  async function baixar(url: string): Promise<Buffer | null> {
    const falta = ultima + intervalo - Date.now();
    if (falta > 0) await esperar(falta);
    ultima = Date.now();
    let r: Response;
    try {
      r = await doFetch(url, { signal: AbortSignal.timeout(30_000) });
    } catch (e) {
      throw new FalhaPassageira(`${url}: ${String(e)}`);
    }
    if (r.status === 429 || r.status >= 500) throw new FalhaPassageira(`${url}: HTTP ${r.status}`);
    if (!r.ok || !(r.headers.get('content-type') ?? 'image/').startsWith('image/')) return null;
    const dados = Buffer.from(await r.arrayBuffer());
    return dados.length && dados.length <= MAX_BYTES ? dados : null;
  }

  return async ({ materiaId }, { db, log }) => {
    const [m] = await db
      .select({ capaUrl: materias.capaUrl, corpoHtml: materias.corpoHtml, publicadaEm: materias.publicadaEm, criadoEm: materias.criadoEm })
      .from(materias)
      .where(eq(materias.id, materiaId));
    if (!m) return { copiadas: 0, falhas: 0 };
    const data = m.publicadaEm ?? m.criadoEm;
    const pasta = `${data.getUTCFullYear()}/${String(data.getUTCMonth() + 1).padStart(2, '0')}`;
    const urls = [...(m.capaUrl ? [m.capaUrl] : []), ...imagensDoCorpo(m.corpoHtml)].filter((u) => EXTERNA.test(u));
    const mapa = await mapaCopiadas(db, urls);
    let copiadas = 0;
    let falhas = 0;
    let passageira: string | null = null;

    for (const [ordem, origem] of urls.entries()) {
      if (mapa.has(origem)) continue;
      try {
        const dados = await baixar(origem);
        if (!dados) {
          falhas++;
          log(`${origem}: não é uma imagem disponível, fica a URL original`);
          continue;
        }
        const meta = await sharp(dados).metadata();
        const ext = EXTENSOES[meta.format ?? ''];
        if (!ext) throw new Error(`formato ${meta.format} não aceito`);
        const nome = `${createHash('sha256').update(dados).digest('hex').slice(0, 32)}.${ext}`;
        await mkdir(join(op.dir, pasta), { recursive: true });
        await gravar(join(op.dir, pasta, nome), dados);
        const url = `${prefixo}/${pasta}/${nome}`;
        await db.insert(midias).values({ materiaId, url, origemUrl: origem, largura: meta.width, altura: meta.height, ordem });
        mapa.set(origem, url);
        copiadas++;
      } catch (e) {
        if (e instanceof FalhaPassageira) passageira = e.message;
        else {
          falhas++;
          log(`${origem}: ${String(e)}`);
        }
      }
    }

    // Versões menores da capa (também quando a capa já tinha sido copiada por outra matéria).
    const capa = m.capaUrl && mapa.get(m.capaUrl);
    if (capa) {
      const local = join(op.dir, capa.slice(prefixo.length + 1));
      let original: Buffer | null = null;
      for (const largura of LARGURAS_CAPA) {
        const destino = join(op.dir, urlReduzida(capa, largura).slice(prefixo.length + 1));
        if (await existe(destino)) continue;
        try {
          original ??= await readFile(local);
          await gravar(destino, await sharp(original, { animated: false }).resize({ width: largura, withoutEnlargement: true }).webp({ quality: 78 }).toBuffer());
        } catch (e) {
          log(`capa ${capa} sem versão de ${largura} px: ${String(e)}`);
        }
      }
    }

    if (mapa.size) {
      const nova = aplicarMapa(m, mapa);
      // Só grava se ninguém mexeu na matéria enquanto baixava; se mexeu, o BullMQ tenta de novo (sem rebaixar).
      const feitas = await db
        .update(materias)
        .set({ capaUrl: nova.capaUrl, corpoHtml: nova.corpoHtml })
        .where(and(eq(materias.id, materiaId), sql`${materias.capaUrl} is not distinct from ${m.capaUrl}`, eq(materias.corpoHtml, m.corpoHtml)))
        .returning({ id: materias.id });
      if (!feitas.length) throw new Error(`matéria ${materiaId} mudou durante a cópia; tentando de novo`);
    }
    // Erro de rede/429/5xx: o que deu certo já ficou; o BullMQ tenta de novo o resto mais tarde.
    if (passageira) throw new Error(`cópia incompleta, tento de novo: ${passageira}`);
    return { copiadas, falhas };
  };
}
