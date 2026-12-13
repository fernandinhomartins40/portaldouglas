import { describe, expect, it } from 'vitest';
import { criarDadosExemplo } from '@/data/exemplo';
import { ultimas48h, xmlNoticias } from './noticias';

describe('sitemap de notícias', () => {
  it('pega só as últimas 48 h e sem publicidade', async () => {
    const agora = Date.parse('2026-12-13T12:00:00-03:00');
    const itens = await ultimas48h(criarDadosExemplo(), agora);
    expect(itens.length).toBeGreaterThan(0);
    for (const m of itens) {
      expect(agora - Date.parse(m.publicadaEm)).toBeLessThanOrEqual(48 * 3600_000);
      expect(m.patrocinada).toBe(false);
    }
  });

  it('escapa o XML', () => {
    const xml = xmlNoticias([
      { id: '1', url: '/2026/12/a.html', titulo: 'Farma & Farma <promo>', resumo: '', capaUrl: null, cidade: null,
        editoria: { slug: 'geral', nome: 'Geral' }, plantao: false, patrocinada: false, publicadaEm: '2026-12-13T10:00:00-03:00' },
    ]);
    expect(xml).toContain('<news:title>Farma &amp; Farma &lt;promo&gt;</news:title>');
    expect(xml).toContain('<loc>https://portaldouglas.com/2026/12/a.html</loc>');
  });
});
