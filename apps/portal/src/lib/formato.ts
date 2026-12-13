export const SITE_URL = 'https://portaldouglas.com';
export const NOME_SITE = 'Portal Douglas Souza';
const FUSO = 'America/Sao_Paulo';

export const urlAbsoluta = (caminho: string) => SITE_URL + (caminho.startsWith('/') ? caminho : `/${caminho}`);

/** Valida os segmentos de /AAAA/MM/slug.html (rota do Blogger). Devolve o slug sem .html. */
export function partesDaMateria(ano: string, mes: string, arquivo: string) {
  const m = /^([a-z0-9][a-z0-9_-]*)\.html$/i.exec(arquivo);
  if (!/^\d{4}$/.test(ano) || !/^(0[1-9]|1[0-2])$/.test(mes) || !m?.[1]) return null;
  return { ano, mes, slug: m[1] };
}

const dia = new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' });
const hora = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const diaMes = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, day: '2-digit', month: '2-digit' });
const extenso = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, day: 'numeric', month: 'long', year: 'numeric' });
const semana = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, weekday: 'long' });

/** 0 = hoje, 1 = ontem, ... (no fuso de Brasília) */
function diasAtras(iso: string, agora: Date) {
  const d = (x: Date) => Date.parse(dia.format(x));
  return Math.round((d(agora) - d(new Date(iso))) / 86_400_000);
}

/** Linha do dia: "10:21", "Ontem 18:34" ou "12/12 18:34" */
export function rotuloHora(iso: string, agora = new Date()) {
  const h = hora.format(new Date(iso));
  const n = diasAtras(iso, agora);
  if (n === 0) return h;
  if (n === 1) return `Ontem ${h}`;
  return `${diaMes.format(new Date(iso))} ${h}`;
}

/** Linha do autor: "hoje, 10:21", "ontem, 18:34" ou "12 de dezembro de 2026, 10:21" */
export function quando(iso: string, agora = new Date()) {
  const h = hora.format(new Date(iso));
  const n = diasAtras(iso, agora);
  if (n === 0) return `hoje, ${h}`;
  if (n === 1) return `ontem, ${h}`;
  return `${extenso.format(new Date(iso))}, ${h}`;
}

export const horaDe = (iso: string) => hora.format(new Date(iso));

/** "Domingo, 13 de dezembro de 2026" */
export function dataPorExtenso(agora = new Date()) {
  const s = semana.format(agora);
  return `${s.charAt(0).toUpperCase()}${s.slice(1)}, ${extenso.format(agora)}`;
}

/** Duração estimada da leitura em voz alta (150 palavras por minuto): "1 min 40 s" */
export function duracaoAudio(html: string) {
  const palavras = html.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  const seg = Math.max(10, Math.round((palavras / 150) * 60));
  const min = Math.floor(seg / 60);
  const resto = seg % 60;
  if (!min) return `${resto} s`;
  return resto ? `${min} min ${resto} s` : `${min} min`;
}

export const linkWhatsApp = (texto: string, numero = '') =>
  `https://wa.me/${numero.replace(/\D/g, '')}?text=${encodeURIComponent(texto)}`;

/** Número da redação para "Tenho informação" e "Envie sua notícia" (só dígitos, com DDI). */
export const WHATSAPP_REDACAO = process.env.NEXT_PUBLIC_WHATSAPP_REDACAO ?? '';

/** Coloca o conteúdo do meio (publicidade) depois do 2º parágrafo. */
export function dividirCorpo(html: string, depoisDe = 2): [string, string] {
  let pos = -1;
  for (let i = 0; i < depoisDe; i++) {
    pos = html.indexOf('</p>', pos + 1);
    if (pos === -1) return [html, ''];
  }
  const corte = pos + '</p>'.length;
  return [html.slice(0, corte), html.slice(corte)];
}

const IFRAME = /<iframe\b[^>]*\bsrc="(https:\/\/(?:www\.)?(?:youtube\.com|youtube-nocookie\.com|blogger\.com)\/[^"]+)"[^>]*>\s*<\/iframe>/i;
/** Título colado no vídeo ("Assista a entrevista:"), só com tags de bloco entre os dois. */
const TITULO_ANTES = /<h([1-6])\b[^>]*>((?:(?!<h[1-6]\b)[\s\S])*?)<\/h\1>(?:\s|&nbsp;|<(?!img\b|iframe\b)[^>]+>)*$/i;

/** Tira do corpo o primeiro vídeo (YouTube ou Blogger), que passa a tocar na foto de destaque. */
export function separarVideo(html: string): { video: string | null; chamada: string; corpo: string } {
  const m = IFRAME.exec(html);
  if (!m) return { video: null, chamada: '', corpo: html };
  let antes = html.slice(0, m.index);
  let chamada = 'Assistir ao vídeo';
  const titulo = TITULO_ANTES.exec(antes);
  const texto = titulo?.[2]!.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim().replace(/:$/, '') ?? '';
  if (titulo && /^(assista|veja|confira)(?!\p{L})/iu.test(texto) && texto.length <= 120) {
    if (texto.includes(' ') && !texto.includes('&')) chamada = texto;
    antes = antes.slice(0, titulo.index) + titulo[0].slice(titulo[0].toLowerCase().indexOf(`</h${titulo[1]}>`) + 5);
  }
  const video = new URL(m[1]!.replace(/&amp;/g, '&'));
  video.searchParams.set('autoplay', '1');
  return { video: video.href, chamada, corpo: antes + html.slice(m.index + m[0].length) };
}
