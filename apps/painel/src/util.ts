import { ErroApi } from './api';
import type { Status } from './tipos';

export const ROTULO_STATUS: Record<Status, string> = {
  rascunho: 'Rascunho',
  revisao: 'Em revisão',
  agendada: 'Agendada',
  publicada: 'Publicada',
};

const dois = (n: number) => String(n).padStart(2, '0');

/** ISO -> valor do <input type="datetime-local"> (hora do aparelho). */
export function paraCampoData(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}T${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

/** Valor do <input type="datetime-local"> -> ISO (ou null se vazio/ inválido). */
export function deCampoData(valor: string): string | null {
  const d = new Date(valor);
  return valor && !Number.isNaN(d.getTime()) ? d.toISOString() : null;
}

/** "14/12 às 16:05" (este ano) ou "14/12/2025". */
export function formatarData(iso: string | null, agora = new Date()): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (d.getFullYear() !== agora.getFullYear()) return `${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${d.getFullYear()}`;
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)} às ${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

/** "trânsito, PR-466 , trânsito" -> ["trânsito", "PR-466"] */
export const tagsDeTexto = (texto: string): string[] => [...new Set(texto.split(',').map((t) => t.trim()).filter(Boolean))];

/**
 * O servidor guarda o vídeo do YouTube como <iframe> solto (o sanitizador tira os data-*), e as matérias
 * do Blogger também vêm assim. O editor só reconhece o vídeo dentro de <div data-youtube-video>.
 */
export function embrulharYoutube(html: string): string {
  const iframe = String.raw`<iframe[^>]*src="https:\/\/(?:www\.)?youtube(?:-nocookie)?\.com\/embed\/[^"]+"[^>]*><\/iframe>`;
  return html.replace(
    new RegExp(String.raw`<div[^>]*>\s*(${iframe})\s*<\/div>|(${iframe})`, 'g'),
    (_t, dentro: string | undefined, solto: string | undefined) => `<div data-youtube-video="">${dentro ?? solto}</div>`,
  );
}

/** A IA (outro serviço) pode estar desligada ou ainda não existir: aí o painel segue sem ela. */
export const iaIndisponivel = (e: unknown) => e instanceof ErroApi && (e.status === 503 || e.status === 404 || e.status === 501);
