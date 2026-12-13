import sanitizeHtml from 'sanitize-html';
import { Parser } from 'htmlparser2';
import { classificar, tabelaPadrao } from './marcadores.js';
import { normalizarTitulo } from './titulo.js';
import type { EntradaBlogger } from './feed.js';

export interface PostImportado {
  bloggerId: string;
  bloggerUrl: string;
  /** Caminho exatamente como no Blogger: /AAAA/MM/slug.html */
  urlPath: string;
  titulo: string;
  resumo: string;
  corpoHtml: string;
  capaUrl: string | null;
  imagens: string[];
  /** Marcadores originais do Blogger, sem mexer. */
  marcadores: string[];
  cidadeSlug: string | null;
  editoriaSlug: string;
  tags: string[];
  plantao: boolean;
  patrocinada: boolean;
  publicadaEm: Date;
  atualizadaEm: Date;
}

const OPCOES_SANITIZE: sanitizeHtml.IOptions = {
  allowedTags: [
    'p', 'div', 'span', 'br', 'hr', 'b', 'strong', 'i', 'em', 'u', 's', 'sub', 'sup', 'a', 'img',
    'ul', 'ol', 'li', 'blockquote', 'h2', 'h3', 'h4', 'h5', 'h6',
    'table', 'thead', 'tbody', 'tr', 'td', 'th', 'figure', 'figcaption', 'iframe',
  ],
  allowedAttributes: {
    '*': ['style'],
    a: ['href', 'target', 'rel'],
    img: ['src', 'alt', 'width', 'height'],
    iframe: ['src', 'width', 'height', 'allowfullscreen'],
    td: ['colspan', 'rowspan'],
    th: ['colspan', 'rowspan'],
  },
  // Só alinhamento; fonte, cor, tamanho, posição etc. saem.
  allowedStyles: { '*': { 'text-align': [/^(left|right|center|justify)$/] } },
  allowedSchemes: ['http', 'https', 'mailto', 'tel'],
  allowedSchemesByTag: { img: ['http', 'https'], iframe: ['https'] },
  // YouTube; www.blogger.com é o vídeo enviado direto no Blogger (video.g), também conteúdo do próprio blog.
  allowedIframeHostnames: ['www.youtube.com', 'youtube.com', 'www.youtube-nocookie.com', 'www.blogger.com'],
  transformTags: {
    a: (tagName, attribs) => ({
      tagName,
      attribs: attribs.target === '_blank' ? { ...attribs, rel: 'noopener noreferrer' } : attribs,
    }),
  },
  exclusiveFilter: (frame) => frame.tag === 'iframe' && !frame.attribs.src,
};

export function sanitizar(html: string): string {
  return sanitizeHtml(html, OPCOES_SANITIZE).trim();
}

/** Troca miniatura do Blogger (/s72-c/, /w72-h72-p-k-no-nu/, =s72-c) pela versão de 1600 px. */
export function imagemGrande(url: string): string {
  return url
    .replace(/\/(?:s\d+(?:-[a-z]+)*|w\d+-h\d+(?:-[a-z0-9]+)*)\//i, '/w1600/')
    .replace(/=(?:s\d+(?:-[a-z]+)*|w\d+-h\d+(?:-[a-z0-9]+)*)$/i, '=w1600')
    .replace(/(img\.youtube\.com\/vi\/[^/]+\/)default\.jpg$/, '$1hqdefault.jpg');
}

const BLOCO = new Set(['p', 'div', 'br', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'tr', 'figcaption']);

/** Texto puro do HTML, uma linha por bloco. */
export function textoDoHtml(html: string): string[] {
  const linhas: string[] = [];
  let atual = '';
  const quebrar = () => {
    const l = atual.replace(/\s+/g, ' ').trim();
    if (l) linhas.push(l);
    atual = '';
  };
  const parser = new Parser({
    ontext: (t) => (atual += t),
    onopentag: (n) => BLOCO.has(n) && quebrar(),
    onclosetag: (n) => BLOCO.has(n) && quebrar(),
  });
  parser.write(html);
  parser.end();
  quebrar();
  return linhas;
}

/** Primeiras frases do texto, até ~200 caracteres. */
/** Fim de frase: pontuação, espaço e começo de outra. "R$ 341.730,00", "Dr. Márcio" e "J. Silva" não cortam. */
const FIM_DE_FRASE = /(?<=[.!?…])(?<!(?:^|[\s("])(?:[Dd]ra?|[Ss]ra?|[Aa]v|[Pp]rofa?|[Ee]ng|[Aa]rt|[Dd]ep|[Vv]er|\p{Lu})\.)\s+(?=[^\p{Ll}\s])/u;

export function gerarResumo(html: string, limite = 200): string {
  const frases = textoDoHtml(html)
    .filter((l) => !/^siga (o|a|nos|nosso)/i.test(l)) // "Siga o Portal Douglas Souza no Facebook"
    .filter((l) => !/^(assista|veja|confira)[^.!?]{0,120}:$/i.test(l)) // "Assista a entrevista:"
    .map((l) => (/[.!?…:]$/.test(l) ? l : `${l}.`))
    .flatMap((l) => l.split(FIM_DE_FRASE));
  let resumo = '';
  for (const f of frases) {
    if (resumo && `${resumo} ${f}`.length > limite) break;
    resumo = `${resumo} ${f}`.trim();
  }
  if (resumo.length <= limite) return resumo;
  const corte = resumo.slice(0, limite - 1);
  return `${corte.slice(0, corte.lastIndexOf(' ') > 0 ? corte.lastIndexOf(' ') : corte.length).replace(/[\s,;:.]+$/, '')}…`;
}

function imagensDoHtml(html: string): string[] {
  const urls: string[] = [];
  for (const m of html.matchAll(/<img\b[^>]*\bsrc="([^"]+)"/g)) {
    const url = (m[1] ?? '').replace(/&amp;/g, '&');
    if (url && !urls.includes(url)) urls.push(url);
  }
  return urls;
}

export function normalizarPost(e: EntradaBlogger, tabela = tabelaPadrao): PostImportado {
  const bloggerId = /post-(\d+)$/.exec(e.id.$t)?.[1];
  if (!bloggerId) throw new Error(`id do Blogger inesperado: ${e.id.$t}`);
  const bloggerUrl = e.link.find((l) => l.rel === 'alternate')?.href;
  if (!bloggerUrl) throw new Error(`post ${bloggerId} sem link "alternate" (rascunho ou página?)`);
  const corpoHtml = sanitizar(e.content?.$t ?? e.summary?.$t ?? '');
  const imagens = imagensDoHtml(corpoHtml);
  const capa = imagens[0] ?? e.media$thumbnail?.url;
  const marcadores = (e.category ?? []).map((c) => c.term);
  const titulo = normalizarTitulo(e.title.$t, tabela);
  const c = classificar(marcadores, titulo, tabela);
  return {
    bloggerId,
    bloggerUrl,
    urlPath: new URL(bloggerUrl).pathname,
    titulo,
    resumo: gerarResumo(corpoHtml),
    // A 1ª imagem já aparece como capa; sem isto sairia duas vezes na matéria.
    corpoHtml: corpoHtml.replace(/<img\b[^>]*>/, ''),
    capaUrl: capa ? imagemGrande(capa) : null,
    imagens,
    marcadores,
    cidadeSlug: c.cidadeSlug,
    editoriaSlug: c.editoriaSlug,
    tags: c.tags,
    plantao: c.plantao,
    patrocinada: c.patrocinada,
    publicadaEm: new Date(e.published.$t),
    atualizadaEm: new Date(e.updated.$t),
  };
}
