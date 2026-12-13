import type { MateriaResumo, PortalData } from '@/data';
import { NOME_SITE, urlAbsoluta } from './formato';

const esc = (s: string) =>
  s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c] ?? c);

/** Matérias das últimas 48 h (regra do Google Notícias), sem publicidade. */
export async function ultimas48h(dados: PortalData, agora = Date.now()): Promise<MateriaResumo[]> {
  const limite = agora - 48 * 3600_000;
  const saida: MateriaResumo[] = [];
  let cursor: string | undefined;
  // A lista vem do mais novo ao mais antigo; para no primeiro item fora da janela.
  for (let i = 0; i < 100; i++) {
    const p = await dados.materias({ cursor });
    for (const m of p.itens) {
      if (Date.parse(m.publicadaEm) < limite) return saida;
      if (!m.patrocinada) saida.push(m);
    }
    if (!p.proximo) break;
    cursor = p.proximo;
  }
  return saida;
}

export function xmlNoticias(itens: MateriaResumo[]) {
  const urls = itens
    .map(
      (m) => `<url><loc>${esc(urlAbsoluta(m.url))}</loc><news:news><news:publication><news:name>${esc(NOME_SITE)}</news:name><news:language>pt</news:language></news:publication><news:publication_date>${esc(m.publicadaEm)}</news:publication_date><news:title>${esc(m.titulo)}</news:title></news:news></url>`,
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${urls}
</urlset>`;
}
