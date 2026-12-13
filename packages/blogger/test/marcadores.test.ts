import { describe, expect, it } from 'vitest';
import { cidadeNoTitulo, classificar, marcadorMapeado, relatorioNaoMapeados, tabelaPadrao } from '../src/index.js';
import { amostraResumo } from './amostra.js';

describe('classificar', () => {
  it('Plantão Policial + cidade', () => {
    expect(classificar(['Laranjal', 'Plantão Policial'], 'Mulher perde R$ 70 mil')).toEqual({
      editoriaSlug: 'plantao-policial', cidadeSlug: 'laranjal', tags: [], plantao: true, patrocinada: false,
    });
  });

  it('publicidade vence as outras editorias e marca patrocinada', () => {
    const c = classificar(['Feliz Natal', 'Informação publicitária', 'Palmital'], 'Feliz Natal');
    expect(c).toMatchObject({ editoriaSlug: 'informacao-publicitaria', cidadeSlug: 'palmital', patrocinada: true, plantao: false });
    expect(c.tags).toEqual(['Datas comemorativas']);
    expect(classificar(['Publicidade'], 'x').patrocinada).toBe(true);
  });

  it('sinônimos viram a mesma editoria e a mesma tag', () => {
    for (const m of ['Covid-19', 'Coronavírus', 'covid 19']) expect(classificar([m], 'x')).toMatchObject({ editoriaSlug: 'saude', tags: ['Covid-19'] });
    for (const m of ['Vacina', 'Vacinas', 'Imunização']) expect(classificar([m], 'x').tags).toEqual(['Vacinação']);
    for (const m of ['Prisão', 'Prisão e apreensão']) expect(classificar([m], 'x')).toMatchObject({ editoriaSlug: 'plantao-policial', plantao: true, tags: ['Prisão'] });
    for (const m of ['Obituário', 'Luto', 'Nota de falecimento']) expect(classificar([m], 'x').editoriaSlug).toBe('falecimentos');
  });

  it('cidade pelo título quando não há marcador de cidade', () => {
    expect(classificar(['Plantão Policial'], '🚨 PALMITAL | Briga').cidadeSlug).toBe('palmital');
    expect(classificar([], 'Incêndio destrói completamente casa em Palmital')).toMatchObject({ cidadeSlug: 'palmital', editoriaSlug: 'cidades' });
    expect(cidadeNoTitulo('Polícia prende homem em Laranjeiras do Sul')).toBe('laranjeiras-do-sul');
    expect(cidadeNoTitulo('Ponte entre Palmital e Marquinho')).toBe('palmital');
    expect(cidadeNoTitulo('Acidente no Paraná')).toBeNull();
  });

  it('Região/Geral com cidade vai para Cidades; sem nada vai para Geral', () => {
    expect(classificar(['Região'], 'Carreta tomba em Nova Tebas')).toMatchObject({ editoriaSlug: 'cidades', cidadeSlug: 'nova-tebas' });
    expect(classificar(['Geral'], 'Pedágios ficam mais caros')).toMatchObject({ editoriaSlug: 'geral', cidadeSlug: null });
  });

  it('marcador desconhecido vira tag e entra no relatório', () => {
    expect(classificar(['Plantão Policial', 'Sorvete grátis'], 'x').tags).toEqual(['Sorvete grátis']);
    expect(relatorioNaoMapeados([{ marcadores: ['B', 'A', 'Geral'] }, { marcadores: ['B'] }])).toEqual([
      { marcador: 'B', contagem: 2 }, { marcador: 'A', contagem: 1 },
    ]);
  });

  it('tabela aponta só para editorias que existem', () => {
    const slugs = new Set(tabelaPadrao.editorias.map((e) => e.slug));
    expect(tabelaPadrao.editorias).toHaveLength(12);
    for (const r of Object.values(tabelaPadrao.marcadores)) expect(slugs).toContain(r.editoria);
  });

  it('a amostra real só tem marcadores mapeados, exceto os listados aqui', () => {
    const naoMapeados = relatorioNaoMapeados(amostraResumo.map((e) => ({ marcadores: (e.category ?? []).map((c) => c.term) })));
    expect(naoMapeados).toEqual([]);
    expect(marcadorMapeado('Plantão Policial')).toBe(true);
  });
});
