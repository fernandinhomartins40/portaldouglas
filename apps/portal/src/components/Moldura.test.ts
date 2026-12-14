import { describe, expect, it } from 'vitest';
import { escolherAnuncios, type AnuncioAlvo } from './Moldura';

const anuncio = (slug: string, anunciante: string, extra: Partial<AnuncioAlvo> = {}): AnuncioAlvo => ({
  slug, anunciante, texto: slug, imagemUrl: `/${slug}.webp`, largura: 800, altura: 100, link: null, posicao: 'faixa', ...extra,
});
const lista = [
  anuncio('a1', 'A'),
  anuncio('a2', 'A'),
  anuncio('b', 'B'),
  anuncio('c', 'C', { cidades: ['laranjal'] }),
  anuncio('d', 'D', { editorias: ['politica'] }),
  anuncio('l', 'L', { posicao: 'lateral' }),
];
const slugs = (o: Partial<Parameters<typeof escolherAnuncios>[1]>) =>
  escolherAnuncios(lista, { posicao: 'faixa', quantos: 1, espaco: 0, minuto: 0, ...o }).map((a) => a.slug);

describe('escolherAnuncios', () => {
  it('cada espaço da página mostra um anunciante diferente', () => {
    const vistos = [0, 1].map((espaco) => slugs({ espaco })[0]);
    expect(new Set(vistos).size).toBe(2);
  });

  it('anúncio segmentado só aparece na cidade/editoria escolhida', () => {
    const todos = (o: Partial<Parameters<typeof escolherAnuncios>[1]>) => new Set([0, 1, 2, 3, 4, 5].flatMap((minuto) => slugs({ ...o, minuto })));
    expect(todos({})).toEqual(new Set(['a1', 'a2', 'b']));
    expect(todos({ cidade: 'laranjal' })).toContain('c');
    expect(todos({ cidade: 'palmital' })).not.toContain('c');
    expect(todos({ editoria: 'politica' })).toContain('d');
  });

  it('rodízio por minuto passa por todos os anunciantes e alterna as artes', () => {
    const porMinuto = [0, 1, 2, 3, 4, 5].map((minuto) => slugs({ minuto })[0]);
    expect(new Set(porMinuto)).toEqual(new Set(['a1', 'a2', 'b']));
    expect(slugs({ posicao: 'lateral', quantos: 2 })).toEqual(['l']);
  });
});
