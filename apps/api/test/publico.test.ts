import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema } from '@pd/db';
import { Anuncio, ErroApi, Home, ListaMaterias, Materia } from '@pd/shared';
import { criarMateria, horasAtras, preparar } from './ajuda.js';

let t: Awaited<ReturnType<typeof preparar>>;
beforeAll(async () => {
  t = await preparar();
});
afterAll(() => t.fechar());
beforeEach(async () => {
  await t.db.delete(schema.materias);
});

const get = (url: string) => t.app.inject({ method: 'GET', url });

describe('saúde, cidades e editorias', () => {
  it('healthcheck consulta o banco', async () => {
    const r = await get('/api/saude');
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ ok: true });
  });

  it('lista as 14 cidades e as 12 editorias em ordem', async () => {
    const cidades = (await get('/api/public/cidades')).json();
    expect(cidades).toHaveLength(14);
    expect(cidades[0]).toEqual({ slug: 'palmital', nome: 'Palmital', uf: 'PR' });
    const editorias = (await get('/api/public/editorias')).json();
    expect(editorias).toHaveLength(12);
    expect(editorias[0].slug).toBe('plantao-policial');
  });

  it('lista só os anúncios ativos', async () => {
    await t.db.update(schema.anuncios).set({ ativo: false }).where(eq(schema.anuncios.slug, 'dubena-faixa'));
    const lista = Anuncio.array().parse((await get('/api/public/anuncios')).json());
    expect(lista[0]!.slug).toBe('prefeitura-laranjal-faixa');
    expect(lista.some((a) => a.posicao === 'lateral')).toBe(true);
    expect(lista.some((a) => a.slug === 'dubena-faixa')).toBe(false);
  });

  it('rota inexistente responde no formato único de erro', async () => {
    const r = await get('/api/nao-existe');
    expect(r.statusCode).toBe(404);
    expect(ErroApi.parse(r.json()).codigo).toBe('nao_encontrado');
  });
});

describe('home', () => {
  it('plantão é a matéria de plantão mais recente das últimas 6 h', async () => {
    await criarMateria(t.db, { slug: 'plantao-velho', plantao: true, publicadaEm: horasAtras(7) });
    const recente = await criarMateria(t.db, { slug: 'plantao-novo', plantao: true, publicadaEm: horasAtras(2) });
    await criarMateria(t.db, { slug: 'plantao-antes', plantao: true, publicadaEm: horasAtras(3) });
    const home = Home.parse((await get('/api/public/home')).json());
    expect(home.plantao?.id).toBe(recente.id);
    // o plantão não se repete como manchete
    expect(home.manchete?.id).not.toBe(recente.id);
  });

  it('sem plantão nas últimas 6 h, plantao é null', async () => {
    await criarMateria(t.db, { plantao: true, publicadaEm: horasAtras(6.5) });
    const home = Home.parse((await get('/api/public/home')).json());
    expect(home.plantao).toBeNull();
  });

  it('linha do dia traz só as publicadas nas últimas 36 h, da mais nova para a mais antiga', async () => {
    const a = await criarMateria(t.db, { publicadaEm: horasAtras(1) });
    const b = await criarMateria(t.db, { publicadaEm: horasAtras(20) });
    const c = await criarMateria(t.db, { publicadaEm: horasAtras(35) });
    await criarMateria(t.db, { publicadaEm: horasAtras(37) });
    await criarMateria(t.db, { status: 'rascunho', publicadaEm: horasAtras(2) });
    await criarMateria(t.db, { status: 'agendada', publicadaEm: new Date(Date.now() + 60 * 60_000) });
    // publicada com data futura (agendamento) não aparece antes da hora
    await criarMateria(t.db, { publicadaEm: new Date(Date.now() + 60 * 60_000) });
    const home = Home.parse((await get('/api/public/home')).json());
    expect(home.linhaDoDia.map((m) => m.id)).toEqual([a.id, b.id, c.id]);
  });

  it('manchete e destaques ignoram patrocinada e falecimentos; falecimentos têm bloco próprio', async () => {
    await criarMateria(t.db, { slug: 'publi', patrocinada: true, editoria: 'informacao-publicitaria', publicadaEm: horasAtras(0.5) });
    const obito = await criarMateria(t.db, { slug: 'obito', editoria: 'falecimentos', publicadaEm: horasAtras(0.6) });
    const manchete = await criarMateria(t.db, { slug: 'manchete', publicadaEm: horasAtras(1) });
    for (let i = 0; i < 5; i++) await criarMateria(t.db, { publicadaEm: horasAtras(2 + i) });
    const home = Home.parse((await get('/api/public/home')).json());
    expect(home.manchete?.id).toBe(manchete.id);
    expect(home.manchete?.autor.nome).toBe('Redação Portal Douglas');
    expect(home.destaques).toHaveLength(4);
    expect(home.falecimentos.map((m) => m.id)).toEqual([obito.id]);
  });

  it('filtra por cidade e agrupa por cidade', async () => {
    const pal = await criarMateria(t.db, { cidade: 'palmital', publicadaEm: horasAtras(1) });
    const pit = await criarMateria(t.db, { cidade: 'pitanga', publicadaEm: horasAtras(2) });
    for (let i = 0; i < 9; i++) await criarMateria(t.db, { cidade: 'pitanga', publicadaEm: horasAtras(3 + i) });
    await criarMateria(t.db, { cidade: null, publicadaEm: horasAtras(1) });
    await criarMateria(t.db, { cidade: 'laranjal', patrocinada: true });
    await criarMateria(t.db, { cidade: 'laranjal', editoria: 'falecimentos' });

    const geral = Home.parse((await get('/api/public/home')).json());
    expect(geral.porCidade.map((g) => [g.cidade.slug, g.materias.length])).toEqual([
      ['palmital', 1],
      ['pitanga', 9],
    ]);

    const soPitanga = Home.parse((await get('/api/public/home?cidade=pitanga')).json());
    expect(soPitanga.manchete?.id).toBe(pit.id);
    expect(soPitanga.linhaDoDia.every((m) => m.cidade?.slug === 'pitanga')).toBe(true);
    expect(soPitanga.linhaDoDia.map((m) => m.id)).not.toContain(pal.id);
    expect(soPitanga.porCidade.map((g) => g.cidade.slug)).toEqual(['pitanga']);
  });

  it('cidade desconhecida é 404', async () => {
    const r = await get('/api/public/home?cidade=atlantida');
    expect(r.statusCode).toBe(404);
    expect(r.json()).toEqual({ erro: 'Cidade não encontrada.', codigo: 'nao_encontrado' });
  });

  it('banco vazio devolve home vazia válida', async () => {
    const home = Home.parse((await get('/api/public/home')).json());
    expect(home.manchete).toBeNull();
    expect(home.linhaDoDia).toEqual([]);
  });
});

describe('matéria por ano/mês/slug', () => {
  it('acha pela URL do Blogger, com ou sem .html', async () => {
    await criarMateria(t.db, {
      slug: 'acidente-na-br-466',
      urlPath: '/2026/12/acidente-na-br-466.html',
      tags: ['acidente', 'br-466'],
      editoria: 'rodovias',
    });
    for (const url of ['/api/public/materias/2026/12/acidente-na-br-466.html', '/api/public/materias/2026/12/acidente-na-br-466']) {
      const r = await get(url);
      expect(r.statusCode).toBe(200);
      const m = Materia.parse(r.json());
      expect(m.url).toBe('/2026/12/acidente-na-br-466.html');
      expect(m.tags).toEqual(['acidente', 'br-466']);
      expect(m.editoria).toEqual({ slug: 'rodovias', nome: 'Rodovias' });
      expect(m.origem).toBe('blogger');
    }
  });

  it('rascunho e inexistente são 404; parâmetros inválidos são 400', async () => {
    await criarMateria(t.db, { slug: 'oculta', urlPath: '/2026/12/oculta.html', status: 'revisao' });
    expect((await get('/api/public/materias/2026/12/oculta.html')).statusCode).toBe(404);
    expect((await get('/api/public/materias/2026/12/nada.html')).statusCode).toBe(404);
    const r = await get('/api/public/materias/26/13/x.html');
    expect(r.statusCode).toBe(400);
    expect(r.json().codigo).toBe('validacao');
  });
});

describe('lista com cursor', () => {
  it('pagina sem repetir nem pular, inclusive com a mesma data', async () => {
    const mesmaHora = horasAtras(5);
    for (let i = 0; i < 7; i++) await criarMateria(t.db, { publicadaEm: i < 4 ? mesmaHora : horasAtras(10 + i) });
    const vistos: string[] = [];
    let cursor: string | null = null;
    let paginas = 0;
    do {
      const url: string = `/api/public/materias?limite=3${cursor ? `&cursor=${cursor}` : ''}`;
      const lista = ListaMaterias.parse((await get(url)).json());
      vistos.push(...lista.itens.map((m) => m.id));
      cursor = lista.proximo;
      paginas++;
    } while (cursor);
    expect(paginas).toBe(3);
    expect(new Set(vistos).size).toBe(7);
  });

  it('filtra por cidade, editoria e tag', async () => {
    const alvo = await criarMateria(t.db, { cidade: 'goioxim', editoria: 'saude', tags: ['vacina'] });
    await criarMateria(t.db, { cidade: 'goioxim', editoria: 'saude' });
    await criarMateria(t.db, { cidade: 'palmital', editoria: 'saude', tags: ['vacina'] });
    const lista = ListaMaterias.parse((await get('/api/public/materias?cidade=goioxim&editoria=saude&tag=vacina')).json());
    expect(lista.itens.map((m) => m.id)).toEqual([alvo.id]);
    expect(lista.proximo).toBeNull();
  });

  it('cursor adulterado é 400', async () => {
    const r = await get('/api/public/materias?cursor=bGl4bw');
    expect(r.statusCode).toBe(400);
    expect(r.json().campos).toEqual({ cursor: 'Cursor inválido.' });
  });
});
