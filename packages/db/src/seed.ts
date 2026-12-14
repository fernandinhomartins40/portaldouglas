/**
 * Seed idempotente: cidades, editorias e os patrocinadores do blog. Rodar de novo atualiza cidades e
 * editorias; anúncio que já existe fica como está, para não desfazer o que foi mudado no portal.
 */
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { BancoDados } from './cliente.js';
import { anunciantes, anuncios, cidades, editorias } from './schema.js';

export const CIDADES = [
  ['palmital', 'Palmital'],
  ['laranjal', 'Laranjal'],
  ['pitanga', 'Pitanga'],
  ['guarapuava', 'Guarapuava'],
  ['santa-maria-do-oeste', 'Santa Maria do Oeste'],
  ['laranjeiras-do-sul', 'Laranjeiras do Sul'],
  ['marquinho', 'Marquinho'],
  ['goioxim', 'Goioxim'],
  ['mato-rico', 'Mato Rico'],
  ['cantagalo', 'Cantagalo'],
  ['nova-tebas', 'Nova Tebas'],
  ['campina-da-lagoa', 'Campina da Lagoa'],
  ['boa-ventura-de-sao-roque', 'Boa Ventura de São Roque'],
  ['nova-cantu', 'Nova Cantu'],
].map(([slug, nome]) => ({ slug: slug!, nome: nome!, uf: 'PR' }));

export const EDITORIAS = [
  ['plantao-policial', 'Plantão Policial'],
  ['cidades', 'Cidades'],
  ['politica', 'Política'],
  ['saude', 'Saúde'],
  ['rodovias', 'Rodovias'],
  ['esporte-e-eventos', 'Esporte e eventos'],
  ['falecimentos', 'Falecimentos'],
  ['empregos', 'Empregos'],
  ['concursos', 'Concursos'],
  ['economia', 'Economia'],
  ['geral', 'Geral'],
  ['informacao-publicitaria', 'Informação publicitária'],
].map(([slug, nome], i) => ({ slug: slug!, nome: nome!, ordem: (i + 1) * 10 }));

type Linha = [marca: string, anunciante: string, texto: string, largura: number, altura: number, link?: string];
const posicionar = (posicao: 'faixa' | 'lateral', linhas: Linha[]) =>
  linhas.map(([marca, anunciante, texto, largura, altura, link], i) => ({
    slug: `${marca}-${posicao}`,
    anunciante,
    texto,
    imagemUrl: `/anuncios/${marca}-${posicao}.webp`,
    largura,
    altura,
    link: link ?? null,
    posicao,
    ordem: (i + 1) * 10,
  }));

/** Banners do portaldouglas.com.br em dez/2026. Lá nenhum tinha link: aqui só liga para o telefone escrito na arte. */
export const ANUNCIOS = [
  ...posicionar('faixa', [
    ['prefeitura-laranjal', 'Prefeitura de Laranjal', 'Em Laranjal, a dengue não tem vez. Elimine os focos do mosquito. Febre, dor no corpo ou manchas na pele? Procure a unidade de saúde.', 1170, 140],
    ['prefeitura-marquinho', 'Prefeitura de Marquinho', 'A dengue pode matar. Proteja sua família: guarde garrafas e baldes virados para baixo, tampe as lixeiras, coloque areia nos pratos das plantas e limpe lajes e quintais.', 1070, 140],
    ['farma-farma', 'Farma & Farma', 'Farma & Farma', 800, 100],
    ['projetos-alpha', 'Projetos Alpha', 'Projetos Alpha, limpeza e higienizações', 800, 100],
    ['afasma', 'Afasma', 'Afasma, assistência familiar e funeral, 24 horas. Palmital e região. (42) 9 9161-5591', 800, 100, 'tel:+5542991615591'],
    ['info-bras', 'Info-bras Telecom', 'Info-bras Telecom, a internet que você precisa. Ligue ou WhatsApp 0800-016 7030', 800, 100, 'tel:08000167030'],
    ['mazzetto', 'Mazzetto Energia Solar', 'Mazzetto Energia Solar, (42) 99908-8496', 800, 100, 'tel:+5542999088496'],
    ['grupo-trento', 'Grupo Trento', 'Grupo Trento', 800, 100],
    ['lucas-antunes', 'Lucas Antunes Odontologia', 'Lucas Antunes Odontologia', 800, 100],
    ['mariana-cassia-rosa', 'Dra. Mariana Cassia Rosa', 'Consultório odontológico Dra. Mariana Cassia Rosa, cirurgiã-dentista, CRO-PR 31741', 800, 100],
    ['zolandek', 'Zolandek Odontologia', 'Zolandek Odontologia', 800, 100],
    ['unicesumar', 'UniCesumar', 'UniCesumar, educação a distância', 730, 92],
    ['infinity', 'Infinity', 'Infinity, fisioterapia e pilates', 730, 92],
    ['dubena', 'Dubena Supermercado', 'Dubena Supermercado, feito pra você', 730, 92],
    ['previ-vida', 'Funerária Previ Vida', 'Funerária Previ Vida, plano de assistência familiar e funeral, plantão 24 h. Pitanga (42) 3646-4601, Palmital (42) 99839-9823', 730, 92, 'tel:+5542998399823'],
  ]),
  ...posicionar('lateral', [
    ['farma-farma', 'Farma & Farma', 'Farma & Farma', 640, 640],
    ['grupo-trento', 'Grupo Trento', 'Grupo Trento', 564, 682],
    ['afasma', 'Afasma', 'Afasma, assistência familiar, 24 horas. Palmital e região. (42) 99161-5591 e (42) 98863-1100', 640, 640, 'tel:+5542991615591'],
    ['bia-solucoes', 'Bia Soluções Financeiras', 'Bia Soluções Financeiras', 640, 512],
    ['mariana-cassia-rosa', 'Dra. Mariana Cassia Rosa', 'Consultório odontológico Dra. Mariana Cassia Rosa, cirurgiã-dentista, CRO-PR 31741', 640, 363],
    ['zolandek', 'Zolandek Odontologia', 'Zolandek Odontologia', 225, 225],
    ['lourival-da-saude', 'Lourival da Saúde', 'Feliz Natal! Que o espírito do Natal renove a esperança, fortaleça a união e traga mais saúde, paz e conquistas para todas as famílias. Lourival da Saúde', 640, 800],
  ]),
];

/** Prefeituras e figuras públicas: somem no período eleitoral. */
export const INSTITUCIONAIS = ['Prefeitura de Laranjal', 'Prefeitura de Marquinho', 'Lourival da Saúde'];

export async function semear(db: BancoDados): Promise<{ cidades: number; editorias: number; anuncios: number }> {
  await db
    .insert(cidades)
    .values(CIDADES)
    .onConflictDoUpdate({ target: cidades.slug, set: { nome: sql`excluded.nome`, uf: sql`excluded.uf` } });
  await db
    .insert(editorias)
    .values(EDITORIAS)
    .onConflictDoUpdate({ target: editorias.slug, set: { nome: sql`excluded.nome`, ordem: sql`excluded.ordem` } });
  await db.insert(anuncios).values(ANUNCIOS).onConflictDoNothing({ target: anuncios.slug });
  // Anunciantes a partir dos nomes. Só liga anúncio ainda sem anunciante (o painel sempre liga um),
  // e marca o tipo nessa mesma vez: rodar de novo não desfaz a escolha do painel.
  const nomes = [...new Set(ANUNCIOS.map((a) => a.anunciante))];
  await db.insert(anunciantes).values(nomes.map((nome) => ({ nome }))).onConflictDoNothing({ target: anunciantes.nome });
  await db
    .update(anuncios)
    .set({
      anuncianteId: sql`(select ${anunciantes.id} from ${anunciantes} where ${anunciantes.nome} = ${anuncios.anunciante})`,
      tipo: sql`case when ${inArray(anuncios.anunciante, INSTITUCIONAIS)} then 'institucional'::tipo_anuncio else 'comercial'::tipo_anuncio end`,
    })
    .where(and(isNull(anuncios.anuncianteId), inArray(anuncios.anunciante, nomes)));
  return { cidades: CIDADES.length, editorias: EDITORIAS.length, anuncios: ANUNCIOS.length };
}
