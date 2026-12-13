import type { MetadataRoute } from 'next';
import { dados } from '@/data';
import { urlAbsoluta } from '@/lib/formato';

// Gerado em runtime (o build não chama a API); os fetches ficam no cache de dados por 60 s.
export const dynamic = 'force-dynamic';

// shortcut: só as matérias mais recentes (até 50 páginas da API); com os 19 mil posts, trocar por índice de sitemaps (generateSitemaps).
const MAX_PAGINAS = 50;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [cidades, editorias] = await Promise.all([dados.cidades(), dados.editorias()]);
  const materias: MetadataRoute.Sitemap = [];
  let cursor: string | undefined;
  for (let i = 0; i < MAX_PAGINAS; i++) {
    const p = await dados.materias({ cursor });
    for (const m of p.itens) materias.push({ url: urlAbsoluta(m.url), lastModified: m.publicadaEm });
    if (!p.proximo) break;
    cursor = p.proximo;
  }
  return [
    { url: urlAbsoluta('/'), changeFrequency: 'always', priority: 1 },
    { url: urlAbsoluta('/falecimentos'), changeFrequency: 'hourly' },
    ...editorias.filter((e) => e.slug !== 'falecimentos').map((e) => ({ url: urlAbsoluta(`/editoria/${e.slug}`), changeFrequency: 'hourly' as const })),
    ...cidades.map((c) => ({ url: urlAbsoluta(`/cidade/${c.slug}`), changeFrequency: 'hourly' as const })),
    ...materias,
  ];
}
