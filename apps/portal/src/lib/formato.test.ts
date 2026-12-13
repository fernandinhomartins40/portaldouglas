import { describe, expect, it } from 'vitest';
import {
  dataPorExtenso,
  dividirCorpo,
  duracaoAudio,
  linkWhatsApp,
  partesDaMateria,
  quando,
  rotuloHora,
  urlAbsoluta,
} from './formato';

const agora = new Date('2026-12-13T11:00:00-03:00');

describe('datas no fuso de Brasília', () => {
  it('rotula a linha do dia', () => {
    expect(rotuloHora('2026-12-13T10:21:42-03:00', agora)).toBe('10:21');
    expect(rotuloHora('2026-12-12T18:34:00-03:00', agora)).toBe('Ontem 18:34');
    expect(rotuloHora('2026-12-10T07:59:00-03:00', agora)).toBe('10/12 07:59');
  });

  it('usa o dia de Brasília, não o UTC', () => {
    // 23:30 em Brasília já é dia 14 em UTC
    const noite = new Date('2026-12-13T23:30:00-03:00');
    expect(rotuloHora('2026-12-13T00:10:00-03:00', noite)).toBe('00:10');
  });

  it('escreve a linha do autor', () => {
    expect(quando('2026-12-13T10:21:00-03:00', agora)).toBe('hoje, 10:21');
    expect(quando('2026-12-12T09:07:00-03:00', agora)).toBe('ontem, 09:07');
    expect(quando('2026-12-01T08:00:00-03:00', agora)).toBe('1 de dezembro de 2026, 08:00');
  });

  it('escreve a data da barra superior', () => {
    expect(dataPorExtenso(agora)).toBe('Domingo, 13 de dezembro de 2026');
  });
});

describe('URLs', () => {
  it('aceita a rota do Blogger', () => {
    expect(partesDaMateria('2026', '12', 'morador-de-palmital-esta-desaparecido.html')).toEqual({
      ano: '2026',
      mes: '12',
      slug: 'morador-de-palmital-esta-desaparecido',
    });
    expect(partesDaMateria('2026', '12', 'nota-de-falecimento_0229509253.html')?.slug).toBe(
      'nota-de-falecimento_0229509253',
    );
  });

  it('recusa caminhos fora do formato', () => {
    expect(partesDaMateria('2026', '12', 'sem-extensao')).toBeNull();
    expect(partesDaMateria('26', '12', 'a.html')).toBeNull();
    expect(partesDaMateria('2026', '13', 'a.html')).toBeNull();
    expect(partesDaMateria('2026', '12', '..%2Fx.html')).toBeNull();
  });

  it('monta URL absoluta e link do WhatsApp', () => {
    expect(urlAbsoluta('/2026/12/a.html')).toBe('https://portaldouglas.com/2026/12/a.html');
    expect(linkWhatsApp('Olá & tchau', '+55 (42) 99999-0000')).toBe(
      'https://wa.me/5542999990000?text=Ol%C3%A1%20%26%20tchau',
    );
  });
});

describe('corpo da matéria', () => {
  it('divide depois do 2º parágrafo', () => {
    expect(dividirCorpo('<p>a</p><p>b</p><p>c</p>')).toEqual(['<p>a</p><p>b</p>', '<p>c</p>']);
    expect(dividirCorpo('<p>a</p>')).toEqual(['<p>a</p>', '']);
  });

  it('estima o áudio', () => {
    expect(duracaoAudio('<p>' + 'palavra '.repeat(250) + '</p>')).toBe('1 min 40 s');
    expect(duracaoAudio('<p>oi</p>')).toBe('10 s');
  });
});
