import { describe, expect, it, vi } from 'vitest';
import { ErroIa, postar } from './cliente.js';
import { cortar, interpretar, montarMateria } from './montar.js';
import { avisoDeRetirados, tirarDadosPessoais } from './privacidade.js';
import { dividirParaFala } from './voz.js';

const cidades = [
  { slug: 'palmital', nome: 'Palmital' },
  { slug: 'pitanga', nome: 'Pitanga' },
];
const editorias = [
  { slug: 'plantao-policial', nome: 'Plantão Policial' },
  { slug: 'geral', nome: 'Geral' },
];

describe('tirarDadosPessoais', () => {
  it.each([
    ['Ligue (42) 99999-8888 agora', 'Ligue [telefone retirado] agora'],
    ['zap 42 9 9999.8888', 'zap [telefone retirado]'],
    ['fixo +55 42 3658-1234.', 'fixo [telefone retirado].'],
    ['cel 99999-8888', 'cel [telefone retirado]'],
    ['cel 42999998888 ok', 'cel [telefone retirado] ok'],
    ['CPF 123.456.789-09 do autor', 'CPF [CPF retirado] do autor'],
    ['carro placa ABC-1234 preto', 'carro placa [placa retirada] preto'],
    ['moto placa BRA2E19.', 'moto placa [placa retirada].'],
  ])('%s', (entrada, saida) => {
    expect(tirarDadosPessoais(entrada).texto).toBe(saida);
  });

  it('não mexe em valores, datas, CEP, rodovias e anos', () => {
    const t = 'Em 14/12/2026, às 14h30, na PR-466 km 12, CEP 85270-000, R$ 1.500.000,00, BR-277, 2026 e 300 pessoas. COVID-19.';
    expect(tirarDadosPessoais(t)).toEqual({ texto: t, retirados: [] });
  });

  it('aviso conta por tipo', () => {
    const { retirados } = tirarDadosPessoais('(42) 99999-8888, 42 3658-1234 e ABC1D23');
    expect(avisoDeRetirados(retirados)).toBe('Tiramos do texto público: 2 telefones e 1 placa. Confira se a matéria ficou certa.');
    expect(avisoDeRetirados([])).toBeNull();
  });
});

const resposta = (o: object) => JSON.stringify(o);
const boa = {
  titulo: 'ACIDENTE NA PR-466 DEIXA DOIS FERIDOS EM PALMITAL 🚨',
  resumo: 'Batida entre carro e moto aconteceu na manhã desta segunda.',
  paragrafos: ['Dois homens ficaram feridos.', 'O carro de placa ABC-1234 <b>fugiu</b>.'],
  cidadeSlug: 'palmital',
  editoriaSlug: 'plantao-policial',
  tags: ['#acidente', 'PR-466', 'acidente', 'Telefone 42 99999-8888'],
  avisos: ['Falta o horário do acidente.'],
};

describe('interpretar', () => {
  it('arruma título, escapa HTML, tira placa e valida listas', () => {
    const m = interpretar('```json\n' + resposta(boa) + '\n```', cidades, editorias)!;
    expect(m.titulo).not.toMatch(/🚨|ACIDENTE/);
    expect(m.titulo.startsWith('Acidente')).toBe(true);
    expect(m.corpoHtml).toBe('<p>Dois homens ficaram feridos.</p>\n<p>O carro de placa [placa retirada] &lt;b&gt;fugiu&lt;/b&gt;.</p>');
    expect(m.cidadeSlug).toBe('palmital');
    expect(m.editoriaSlug).toBe('plantao-policial');
    expect(m.tags).toEqual(['acidente', 'PR-466']);
    expect(m.avisos[0]).toMatch(/1 telefone e 1 placa/);
    expect(m.avisos).toContain('Falta o horário do acidente.');
  });

  it('cidade e editoria fora da lista viram null/geral com aviso', () => {
    const m = interpretar(resposta({ ...boa, cidadeSlug: 'curitiba', editoriaSlug: 'esportes' }), cidades, editorias)!;
    expect(m.cidadeSlug).toBeNull();
    expect(m.editoriaSlug).toBe('geral');
    expect(m.avisos.join(' ')).toMatch(/cidade.*editoria/s);
  });

  it('lixo vira null', () => {
    expect(interpretar('não sei', cidades, editorias)).toBeNull();
    expect(interpretar(resposta({ titulo: 'x' }), cidades, editorias)).toBeNull();
    expect(interpretar(resposta({ ...boa, paragrafos: ['  '] }), cidades, editorias)).toBeNull();
  });

  it('resumo cortado em até 200 caracteres', () => {
    const m = interpretar(resposta({ ...boa, resumo: 'palavra '.repeat(60) }), cidades, editorias)!;
    expect(m.resumo.length).toBeLessThanOrEqual(200);
    expect(m.resumo.endsWith('…')).toBe(true);
    expect(cortar('curto', 200)).toBe('curto');
  });
});

const fusaiFalso = (...respostas: (string | Response)[]) => {
  const fila = [...respostas];
  return vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => {
    const r = fila.shift()!;
    return typeof r === 'string' ? Response.json({ choices: [{ message: { content: r } }] }) : r;
  });
};
const conexao = (f: typeof fetch) => ({ baseUrl: 'http://fusai/v1/', chave: 'fai_test_x', modelo: 'fuse/deepseek-chat', fetch: f });

describe('montarMateria', () => {
  it('não manda telefone ao modelo e devolve a matéria', async () => {
    const f = fusaiFalso(resposta(boa));
    const m = await montarMateria(conexao(f as unknown as typeof fetch), 'bom dia grupo, acidente, liga (42) 99999-8888', { cidades, editorias });
    expect(m.editoriaSlug).toBe('plantao-policial');
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe('http://fusai/v1/chat/completions');
    const corpo = JSON.parse(String(init!.body));
    expect(corpo.response_format).toEqual({ type: 'json_object' });
    expect(JSON.stringify(corpo)).not.toContain('99999-8888');
    expect((init!.headers as Record<string, string>).authorization).toBe('Bearer fai_test_x');
  });

  it('pede de novo uma vez quando o modelo devolve lixo e depois dá erro claro', async () => {
    const ok = fusaiFalso('lixo', resposta(boa));
    await expect(montarMateria(conexao(ok as unknown as typeof fetch), 'texto', { cidades, editorias })).resolves.toBeTruthy();
    const ruim = fusaiFalso('lixo', 'mais lixo');
    await expect(montarMateria(conexao(ruim as unknown as typeof fetch), 'texto', { cidades, editorias })).rejects.toMatchObject({
      tipo: 'resposta_invalida',
    });
  });
});

describe('postar', () => {
  it('tenta de novo em 5xx e desiste com erro de indisponível', async () => {
    const f = vi.fn(async () => new Response('x', { status: 502 }));
    const e = await postar({ baseUrl: 'http://x', chave: 'k', fetch: f as unknown as typeof fetch }, '/a', '{}').catch((e) => e);
    expect(e).toBeInstanceOf(ErroIa);
    expect(e.tipo).toBe('indisponivel');
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('não repete 402 e explica', async () => {
    const f = vi.fn(async () => new Response('{"error":{"code":"insufficient_funds"}}', { status: 402 }));
    const e = await postar({ baseUrl: 'http://x', chave: 'k', fetch: f as unknown as typeof fetch }, '/a', '{}').catch((e) => e);
    expect(e.tipo).toBe('recusado');
    expect(e.message).toMatch(/créditos/);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('timeout vira indisponível', async () => {
    const f = vi.fn((_u: unknown, init?: RequestInit) => new Promise<Response>((_r, rej) => init!.signal!.addEventListener('abort', () => rej(init!.signal!.reason))));
    const e = await postar({ baseUrl: 'http://x', chave: 'k', timeoutMs: 20, fetch: f as unknown as typeof fetch }, '/a', '{}').catch((e) => e);
    expect(e.tipo).toBe('indisponivel');
  });
});

describe('dividirParaFala', () => {
  it('respeita o tamanho sem cortar frase', () => {
    const texto = Array.from({ length: 50 }, (_, i) => `Frase número ${i} com algum texto.`).join(' ');
    const t = dividirParaFala(texto, 200);
    expect(t.every((x) => x.length <= 200)).toBe(true);
    expect(t.every((x) => x.endsWith('.'))).toBe(true);
    expect(t.join(' ')).toBe(texto);
  });
});
