import { describe, expect, it } from 'vitest';
import { cores, coresEscuro, cssVariaveis, nomeVar } from './index';

describe('tokens', () => {
  it('converte nomes para variáveis CSS', () => {
    expect(nomeVar('azulEscuro')).toBe('--azul-escuro');
    expect(nomeVar('texto2')).toBe('--texto-2');
    expect(nomeVar('vermelhoPlantao')).toBe('--vermelho-plantao');
  });

  it('gera claro e escuro com as mesmas chaves', () => {
    const css = cssVariaveis();
    expect(css).toContain(':root{--azul:#0D45C9;--azul-escuro:#0A3399');
    expect(css).toContain('--publi-fundo:#FFF3D6');
    expect(css).toContain('[data-tema="escuro"]{');
    expect(Object.keys(coresEscuro).sort()).toEqual(Object.keys(cores).sort());
  });
});
