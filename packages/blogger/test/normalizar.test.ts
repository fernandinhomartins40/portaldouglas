import { describe, expect, it } from 'vitest';
import { gerarResumo, imagemGrande, normalizarPost, sanitizar } from '../src/index.js';
import { amostraCompleta, amostraResumo } from './amostra.js';

describe('normalizarPost', () => {
  const p = normalizarPost(amostraCompleta[0]!);

  it('ids, URL e caminho iguais ao Blogger', () => {
    expect(p.bloggerId).toBe('3259438637996800274');
    expect(p.bloggerUrl).toBe('https://www.portaldouglas.com.br/2026/12/morador-de-palmital-esta-desaparecido.html');
    expect(p.urlPath).toBe('/2026/12/morador-de-palmital-esta-desaparecido.html');
  });

  it('todos os posts da amostra têm caminho /AAAA/MM/slug.html', () => {
    for (const e of amostraResumo) expect(normalizarPost(e).urlPath).toMatch(/^\/\d{4}\/\d{2}\/[^/]+\.html$/);
  });

  it('título, resumo, capa e classificação', () => {
    expect(p.titulo).toBe('Morador de Palmital está desaparecido; família pede ajuda para encontrá-lo');
    expect(p.resumo.length).toBeLessThanOrEqual(200);
    expect(p.resumo).toMatch(/^Joel dos Santos Leal estava trabalhando em São Joaquim \(SC\)/);
    expect(p.resumo).not.toMatch(/Siga o Portal/);
    expect(p.capaUrl).toMatch(/\/w1600\/3b273551/);
    expect(p.imagens.length).toBeGreaterThan(0);
    expect(p).toMatchObject({ marcadores: ['Geral'], editoriaSlug: 'cidades', cidadeSlug: 'palmital', plantao: false, patrocinada: false });
    expect(p.publicadaEm.toISOString()).toBe('2026-12-13T13:21:42.533Z');
  });

  it('capa grande a partir da miniatura quando o corpo não tem imagem', () => {
    const e = amostraResumo[0]!;
    expect(normalizarPost(e).capaUrl).toMatch(/\/w1600\/3b273551-389e-4217-b7fe-2a7f4f28f659\.jfif$/);
  });

  it('post com vídeo do YouTube mantém o iframe e usa a miniatura grande', () => {
    const v = normalizarPost(amostraCompleta[4]!);
    expect(v.corpoHtml).toContain('<iframe');
    expect(v.corpoHtml).toContain('https://www.youtube.com/embed/2ElxxlD4Gj4');
    expect(v.capaUrl).toBe('https://img.youtube.com/vi/2ElxxlD4Gj4/hqdefault.jpg');
  });
});

describe('imagemGrande', () => {
  it.each([
    ['https://blogger.googleusercontent.com/img/b/R29v/AVvX/s72-c/foto.jpg', 'https://blogger.googleusercontent.com/img/b/R29v/AVvX/s72-c/foto.jpg'.replace('/s72-c/', '/w1600/')],
    ['https://blogger.googleusercontent.com/img/b/X/w72-h72-p-k-no-nu/foto.png', 'https://blogger.googleusercontent.com/img/b/X/w1600/foto.png'],
    ['https://lh3.googleusercontent.com/abc=s72-c', 'https://lh3.googleusercontent.com/abc=w1600'],
  ])('%s', (de, para) => expect(imagemGrande(de)).toBe(para));
});

describe('sanitizar', () => {
  it('tira script, iframe de fora, eventos e estilos perigosos', () => {
    const html = sanitizar(
      '<p style="font-family: verdana; text-align: center; position: fixed; background: url(javascript:x)" onclick="x()">Oi</p>' +
        '<script>alert(1)</script><iframe src="https://evil.com/x"></iframe>' +
        '<a href="javascript:alert(1)">a</a><img src="x.jpg" onerror="y()"><style>p{}</style>',
    );
    expect(html).toBe('<p style="text-align:center">Oi</p><a>a</a><img src="x.jpg" />');
  });

  it('mantém YouTube e links normais', () => {
    expect(sanitizar('<iframe src="https://www.youtube.com/embed/abc" width="320"></iframe>')).toBe(
      '<iframe src="https://www.youtube.com/embed/abc" width="320"></iframe>',
    );
    expect(sanitizar('<a href="https://x.com" target="_blank">x</a>')).toBe('<a href="https://x.com" target="_blank" rel="noopener noreferrer">x</a>');
  });
});

describe('gerarResumo', () => {
  it('não corta em número nem em abreviação e pula a chamada do vídeo', () => {
    expect(gerarResumo('<h3>Assista a entrevista:</h3><p>O portal conversou com o delegado Dr. Márcio Rocha. Ele explicou o caso.</p>')).toBe(
      'O portal conversou com o delegado Dr. Márcio Rocha. Ele explicou o caso.',
    );
    expect(gerarResumo('<p>A obra custa R$ 341.730,00, com recursos do Estado. Começa em janeiro.</p>')).toBe(
      'A obra custa R$ 341.730,00, com recursos do Estado. Começa em janeiro.',
    );
  });

  it('corta por frase e no máximo ~200 caracteres', () => {
    const r = gerarResumo(`<p>Primeira frase curta.</p><p>${'palavra '.repeat(60)}fim.</p>`);
    expect(r).toBe('Primeira frase curta.');
    const longo = gerarResumo(`<p>${'palavra '.repeat(60)}</p>`);
    expect(longo.length).toBeLessThanOrEqual(200);
    expect(longo.endsWith('…')).toBe(true);
  });

  it('a imagem da capa não se repete no corpo; as outras ficam', () => {
    const p = normalizarPost({
      id: { $t: 'tag:blogger.com,1999:blog-1.post-9' },
      published: { $t: '2026-12-10T10:00:00-03:00' },
      updated: { $t: '2026-12-10T10:00:00-03:00' },
      title: { $t: 'Teste' },
      content: { $t: '<p>Um</p><img src="https://x.com/a.jpg"><p>Dois</p><img src="https://x.com/b.jpg">' },
      link: [{ rel: 'alternate', href: 'https://www.portaldouglas.com.br/2026/12/teste.html' }],
    });
    expect(p.capaUrl).toBe('https://x.com/a.jpg');
    expect(p.corpoHtml).not.toContain('a.jpg');
    expect(p.corpoHtml).toContain('b.jpg');
  });
});
