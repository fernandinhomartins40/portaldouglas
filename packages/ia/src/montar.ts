/** "Montar com IA": texto solto ou mensagem de WhatsApp → matéria pronta para revisão. */
import { normalizarTitulo } from '@pd/blogger';
import { z } from 'zod';
import { conversar, ErroIa, type ConexaoIa } from './cliente.js';
import { avisoDeRetirados, tirarDadosPessoais, type DadoPessoal } from './privacidade.js';

export interface Opcao {
  slug: string;
  nome: string;
}

export interface MateriaMontada {
  titulo: string;
  resumo: string;
  corpoHtml: string;
  cidadeSlug: string | null;
  editoriaSlug: string;
  tags: string[];
  avisos: string[];
}

export const LIMITE_RESUMO = 200;
const EDITORIA_PADRAO = 'geral';

/** O que pedimos ao modelo (o HTML montamos nós, a partir dos parágrafos em texto puro). */
const RespostaModelo = z.object({
  titulo: z.string().trim().min(5),
  resumo: z.string().trim().default(''),
  paragrafos: z.array(z.string()).transform((ps) => ps.map((p) => p.trim()).filter(Boolean)).pipe(z.array(z.string()).min(1)),
  cidadeSlug: z.string().nullish(),
  editoriaSlug: z.string().nullish(),
  tags: z.array(z.string()).default([]),
  avisos: z.array(z.string()).default([]),
});

export function promptSistema(cidades: Opcao[], editorias: Opcao[]): string {
  const lista = (os: Opcao[]) => os.map((o) => `- ${o.slug}: ${o.nome}`).join('\n');
  return `Você é o editor de texto do Portal Douglas, portal de notícias de Palmital (Paraná) e região.
Você recebe um texto solto (mensagem de WhatsApp colada, áudio transcrito, release ou anotação do repórter) e devolve uma matéria jornalística pronta para o editor revisar.

REGRA PRINCIPAL: use só os fatos que estão no texto recebido.
- Não invente nomes, idades, números, datas, horários, lugares, causas, falas, cargos nem consequências.
- Não complete lacunas com suposições ("segundo a polícia", "o caso será investigado") se o texto não disser isso.
- Se faltar informação importante para a notícia (o quê, quem, quando, onde, fonte), escreva com o que há e diga em "avisos" o que falta, em frases curtas para o editor. Exemplo: "Falta o dia e o horário do acidente."
- Se o texto não for uma notícia ou não der para entender, devolva o que conseguir e explique em "avisos".

Título:
- Informativo e direto, de 50 a 110 caracteres, com o fato principal e, se houver, o lugar.
- Só a primeira letra e os nomes próprios em maiúscula. Nada de CAIXA ALTA, emoji, ponto de exclamação, ponto final ou caça-clique.

Resumo: uma frase de até ${LIMITE_RESUMO} caracteres que complementa o título sem repeti-lo.

Corpo ("paragrafos"):
- Parágrafos curtos (1 a 3 frases), em pirâmide invertida: o mais importante primeiro.
- Português correto, linguagem clara, neutra e sem opinião. Corrija a gramática e a pontuação da mensagem original.
- Falas entre aspas, atribuídas a quem falou, só se estiverem no texto.
- Trate pessoas presas ou investigadas como "suspeito" (presunção de inocência). Não identifique menores de idade nem vítimas de violência sexual.
- Texto puro, sem HTML, sem markdown, sem emoji.
- Ignore saudações, "bom dia grupo", pedidos de divulgação, "encaminhada", assinaturas e emojis da mensagem.

Dados pessoais (o texto vai ser público):
- Tire telefones, CPF, RG, placas de veículos e endereço residencial (rua e número da casa de uma pessoa). Pode manter bairro, cidade, rodovia e endereço de lugares públicos ou de comércio.
- Trechos como [telefone retirado], [CPF retirado] ou [placa retirada] já foram tirados antes: não os reproduza, reescreva a frase sem eles.
- Se tirar algum dado pessoal, diga em "avisos" o que foi tirado (sem repetir o dado).

Cidade ("cidadeSlug"): o slug da cidade onde o fato aconteceu, só se for uma destas; se for outra ou não estiver claro, null.
${lista(cidades)}

Editoria ("editoriaSlug"): exatamente um destes slugs.
${lista(editorias)}

Tags: de 3 a 6 assuntos curtos (1 a 3 palavras), em minúsculas exceto nomes próprios, sem #.

Responda somente com um objeto JSON, sem nada antes ou depois, neste formato:
{"titulo": "...", "resumo": "...", "paragrafos": ["...", "..."], "cidadeSlug": "palmital" ou null, "editoriaSlug": "...", "tags": ["..."], "avisos": ["..."]}`;
}

const escapar = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Corta no fim de uma palavra e põe reticências. */
export function cortar(texto: string, limite: number): string {
  if (texto.length <= limite) return texto;
  const corte = texto.slice(0, limite - 1);
  const ultimoEspaco = corte.lastIndexOf(' ');
  return `${(ultimoEspaco > limite / 2 ? corte.slice(0, ultimoEspaco) : corte).replace(/[\s,;:.–-]+$/u, '')}…`;
}

function lerJson(bruto: string): unknown {
  const semCerca = bruto.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const inicio = semCerca.indexOf('{');
  const fim = semCerca.lastIndexOf('}');
  if (inicio < 0 || fim <= inicio) return null;
  try {
    return JSON.parse(semCerca.slice(inicio, fim + 1));
  } catch (_e) {
    return null;
  }
}

/** Valida e arruma a resposta do modelo; `null` se não deu para aproveitar. */
export function interpretar(bruto: string, cidades: Opcao[], editorias: Opcao[], retiradosAntes: DadoPessoal[] = []): MateriaMontada | null {
  const r = RespostaModelo.safeParse(lerJson(bruto));
  if (!r.success) return null;
  const m = r.data;
  const avisos = m.avisos.map((a) => a.trim()).filter(Boolean);
  const retirados = [...retiradosAntes];
  const limpar = (s: string) => {
    const l = tirarDadosPessoais(s);
    retirados.push(...l.retirados);
    return l.texto;
  };

  const titulo = cortar(normalizarTitulo(limpar(m.titulo)).replace(/[.!]+$/u, ''), 140);
  const resumo = cortar(limpar(m.resumo), LIMITE_RESUMO);
  const corpoHtml = m.paragrafos.map((p) => `<p>${escapar(limpar(p))}</p>`).join('\n');

  const cidadeSlug = m.cidadeSlug && cidades.some((c) => c.slug === m.cidadeSlug) ? m.cidadeSlug : null;
  if (m.cidadeSlug && !cidadeSlug) avisos.push('A cidade do fato não está na lista do portal. Confira a cidade.');
  let editoriaSlug = m.editoriaSlug ?? '';
  if (!editorias.some((e) => e.slug === editoriaSlug)) {
    editoriaSlug = editorias.some((e) => e.slug === EDITORIA_PADRAO) ? EDITORIA_PADRAO : (editorias[0]?.slug ?? EDITORIA_PADRAO);
    avisos.push('Não deu para escolher a editoria. Confira a editoria.');
  }

  const vistas = new Set<string>();
  const tags = m.tags
    .map((t) => limpar(t).replace(/^#+/, '').replace(/\s+/g, ' ').trim())
    .filter((t) => t.length > 1 && t.length <= 40 && !t.includes('retirad') && !vistas.has(t.toLowerCase()) && vistas.add(t.toLowerCase()))
    .slice(0, 6);

  const aviso = avisoDeRetirados(retirados);
  if (aviso) avisos.unshift(aviso);
  if (!resumo) avisos.push('A IA não escreveu o resumo. Escreva um antes de publicar.');
  return { titulo, resumo, corpoHtml, cidadeSlug, editoriaSlug, tags, avisos };
}

export const LIMITE_TEXTO = 20_000;

/** Monta a matéria. Se o modelo devolver algo inaproveitável, pede de novo uma vez e depois desiste com erro claro. */
export async function montarMateria(
  conexao: ConexaoIa & { modelo: string },
  texto: string,
  listas: { cidades: Opcao[]; editorias: Opcao[] },
): Promise<MateriaMontada> {
  // O modelo nem vê telefone, CPF e placa.
  const entrada = tirarDadosPessoais(texto.slice(0, LIMITE_TEXTO));
  const mensagens = [
    { role: 'system' as const, content: promptSistema(listas.cidades, listas.editorias) },
    { role: 'user' as const, content: `Texto recebido pela redação:\n"""\n${entrada.texto}\n"""` },
  ];
  let bruto = '';
  for (let tentativa = 1; tentativa <= 2; tentativa++) {
    bruto = await conversar(conexao, mensagens, { json: true });
    const m = interpretar(bruto, listas.cidades, listas.editorias, entrada.retirados);
    if (m) return m;
  }
  throw new ErroIa('resposta_invalida', 'A IA devolveu uma resposta que não deu para usar. Tente de novo.', bruto.slice(0, 500));
}
