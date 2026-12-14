import { expect, it } from 'vitest';
import { tamanho } from './Moldura';

it('escolhe a versão menor da capa', () => {
  expect(tamanho('/midia/2026/12/abc.jpg', 400)).toBe('/midia/2026/12/abc-400.webp');
  expect(tamanho('/midia/2026/12/abc.png', 800)).toBe('/midia/2026/12/abc-800.webp');
  expect(tamanho('/midia/2026/12/abc.jpg', 1600)).toBe('/midia/2026/12/abc.jpg');
  expect(tamanho('https://blogger.googleusercontent.com/img/x/w1600/a.jpg', 400)).toBe('https://blogger.googleusercontent.com/img/x/w400/a.jpg');
});
