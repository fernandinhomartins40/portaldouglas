import dados from './dados/marcadores.json' with { type: 'json' };

export interface Editoria {
  slug: string;
  nome: string;
  plantao?: boolean;
  patrocinada?: boolean;
}

export interface TabelaMarcadores {
  editorias: Editoria[];
  editoriaComCidade: string;
  editoriaPadrao: string;
  marcadores: Record<string, { editoria: string; tag?: string }>;
  cidades: Record<string, { nome: string; marcadores: string[] }>;
  ignorar: string[];
  nomesProprios: string[];
  siglas: string[];
}

export const tabelaPadrao: TabelaMarcadores = dados;

/** Chave de comparação: sem acento, minúscula, só letras/números separados por espaço. */
export function chave(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export interface Classificacao {
  editoriaSlug: string;
  cidadeSlug: string | null;
  tags: string[];
  plantao: boolean;
  patrocinada: boolean;
}

interface Indice {
  marcadores: Map<string, { editoria: string; tag?: string }>;
  cidades: Map<string, string>;
  ignorar: Set<string>;
  prioridade: Map<string, number>;
  /** Nome da cidade (chave) → slug, do nome mais longo para o mais curto. */
  nomesCidade: [string, string][];
}

const indices = new WeakMap<TabelaMarcadores, Indice>();

function indice(t: TabelaMarcadores): Indice {
  let i = indices.get(t);
  if (i) return i;
  const cidades = new Map<string, string>();
  for (const [slug, c] of Object.entries(t.cidades)) {
    cidades.set(chave(c.nome), slug);
    for (const m of c.marcadores) cidades.set(chave(m), slug);
  }
  i = {
    marcadores: new Map(Object.entries(t.marcadores).map(([k, v]) => [chave(k), v])),
    cidades,
    ignorar: new Set(t.ignorar.map(chave)),
    prioridade: new Map(t.editorias.map((e, n) => [e.slug, n])),
    nomesCidade: Object.entries(t.cidades)
      .map(([slug, c]): [string, string] => [chave(c.nome), slug])
      .sort((a, b) => b[0].length - a[0].length),
  };
  indices.set(t, i);
  return i;
}

export function marcadorMapeado(marcador: string, t = tabelaPadrao): boolean {
  const i = indice(t);
  const k = chave(marcador);
  return i.marcadores.has(k) || i.cidades.has(k) || i.ignorar.has(k);
}

/** Cidade citada no título ("PALMITAL |", "em Laranjal"): a que aparece primeiro. */
export function cidadeNoTitulo(titulo: string, t = tabelaPadrao): string | null {
  const texto = ` ${chave(titulo)} `;
  let melhor: { pos: number; slug: string } | null = null;
  for (const [nome, slug] of indice(t).nomesCidade) {
    const pos = texto.indexOf(` ${nome} `);
    if (pos >= 0 && (!melhor || pos < melhor.pos)) melhor = { pos, slug };
  }
  return melhor?.slug ?? null;
}

export function classificar(marcadores: string[], titulo: string, t = tabelaPadrao): Classificacao {
  const i = indice(t);
  let editoria: string | null = null;
  let cidade: string | null = null;
  const tags = new Set<string>();
  for (const m of marcadores) {
    const k = chave(m);
    const regra = i.marcadores.get(k);
    if (regra) {
      if (regra.tag) tags.add(regra.tag);
      if (editoria === null || (i.prioridade.get(regra.editoria) ?? 99) < (i.prioridade.get(editoria) ?? 99)) {
        editoria = regra.editoria;
      }
    }
    const c = i.cidades.get(k);
    if (c && !cidade) cidade = c;
    if (!regra && !c && !i.ignorar.has(k) && m.trim()) tags.add(m.trim());
  }
  cidade ??= cidadeNoTitulo(titulo, t);
  // "Região"/cidade dizem só onde foi; com cidade e sem assunto, vai para Cidades.
  if (editoria === null || (editoria === t.editoriaPadrao && cidade)) {
    editoria = cidade ? t.editoriaComCidade : t.editoriaPadrao;
  }
  const ed = t.editorias.find((e) => e.slug === editoria);
  return {
    editoriaSlug: editoria,
    cidadeSlug: cidade,
    tags: [...tags],
    plantao: ed?.plantao === true,
    patrocinada: ed?.patrocinada === true,
  };
}

/** Marcadores sem regra na tabela, com contagem, do mais frequente ao menos. */
export function relatorioNaoMapeados(
  posts: Iterable<{ marcadores: string[] }>,
  t = tabelaPadrao,
): { marcador: string; contagem: number }[] {
  const contagem = new Map<string, number>();
  for (const p of posts) {
    for (const m of p.marcadores) {
      if (!marcadorMapeado(m, t)) contagem.set(m, (contagem.get(m) ?? 0) + 1);
    }
  }
  return [...contagem]
    .map(([marcador, n]) => ({ marcador, contagem: n }))
    .sort((a, b) => b.contagem - a.contagem || a.marcador.localeCompare(b.marcador, 'pt-BR'));
}
