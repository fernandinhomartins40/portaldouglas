import { cidadesExemplo, editoriasExemplo, linhasExemplo } from './fixtures';
import type { Materia, MateriaResumo, PortalData, Ref } from './tipos';

const TAMANHO_PAGINA = 12;
const CIDADES_DA_HOME = ['palmital', 'laranjal', 'santa-maria-do-oeste'];

const porSlug = (lista: Ref[], slug: string | null): Ref | null =>
  lista.find((r) => r.slug === slug || r.nome === slug) ?? null;

function montar(linha: (typeof linhasExemplo)[number], i: number): Materia {
  const [url, publicadaEm, titulo, editoria, cidade, capaUrl, resumo, plantao] = linha;
  const ed = porSlug(editoriasExemplo, editoria);
  if (!ed) throw new Error(`Editoria desconhecida na fixture: ${editoria}`);
  const cid = porSlug(cidadesExemplo, cidade);
  return {
    id: String(i + 1),
    url,
    titulo,
    resumo,
    capaUrl,
    cidade: cid,
    editoria: ed,
    plantao,
    patrocinada: ed.slug === 'publicidade',
    publicadaEm,
    atualizadaEm: publicadaEm,
    autor: { nome: 'Douglas Souza' },
    origem: 'blogger',
    tags: cid ? [cid.nome] : [],
    corpoHtml: [
      `<p>${resumo}</p>`,
      '<p>Este é um texto de exemplo, usado enquanto o portal não está ligado à API. A matéria completa vem do Blogger pela importação automática.</p>',
      '<p>Quem tiver mais informações pode falar com a redação pelo botão Tenho informação, no fim da página.</p>',
      '<p>As fotos e os detalhes do caso são atualizados assim que a redação confirma as informações com as autoridades.</p>',
      '<p>Siga o Portal Douglas para receber as notícias da sua cidade primeiro.</p>',
    ].join(''),
  };
}

const resumir = (m: Materia): MateriaResumo => ({
  id: m.id,
  url: m.url,
  titulo: m.titulo,
  resumo: m.resumo,
  capaUrl: m.capaUrl,
  cidade: m.cidade,
  editoria: m.editoria,
  plantao: m.plantao,
  patrocinada: m.patrocinada,
  publicadaEm: m.publicadaEm,
});

export function criarDadosExemplo(): PortalData {
  const todas = linhasExemplo.map(montar).sort((a, b) => b.publicadaEm.localeCompare(a.publicadaEm));
  const daCidade = (slug?: string) => (slug ? todas.filter((m) => m.cidade?.slug === slug) : todas);
  const ehNoticia = (m: Materia) => !m.patrocinada && m.editoria.slug !== 'falecimentos';

  return {
    async home(cidade) {
      const lista = daCidade(cidade);
      // Cidade sem notícia própria cai para a região toda.
      const base = lista.some(ehNoticia) ? lista : todas;
      const plantao = base.find((m) => m.plantao) ?? null;
      const candidatas = base.filter((m) => ehNoticia(m) && !m.plantao && m.capaUrl);
      const [manchete = null, ...resto] = candidatas;
      const ordemCidades = cidade ? [cidade, ...CIDADES_DA_HOME.filter((c) => c !== cidade)] : CIDADES_DA_HOME;
      return {
        plantao,
        manchete,
        destaques: resto.slice(0, 2),
        linhaDoDia: base.filter((m) => !m.patrocinada).slice(0, 8).map(resumir),
        porCidade: ordemCidades.slice(0, 3).flatMap((slug) => {
          const ref = porSlug(cidadesExemplo, slug);
          if (!ref) return [];
          return [{ cidade: ref, materias: daCidade(slug).filter(ehNoticia).slice(0, 3).map(resumir) }];
        }),
        falecimentos: todas.filter((m) => m.editoria.slug === 'falecimentos').slice(0, 3).map(resumir),
      };
    },

    async materia(ano, mes, slug) {
      return todas.find((m) => m.url === `/${ano}/${mes}/${slug}.html`) ?? null;
    },

    async materias({ cidade, editoria, tag, cursor }) {
      const filtradas = todas.filter(
        (m) =>
          (!cidade || m.cidade?.slug === cidade) &&
          (!editoria || m.editoria.slug === editoria) &&
          (!tag || m.tags.includes(tag)),
      );
      const inicio = Math.max(0, Number.parseInt(cursor ?? '0', 10) || 0);
      const fim = inicio + TAMANHO_PAGINA;
      return {
        itens: filtradas.slice(inicio, fim).map(resumir),
        proximo: fim < filtradas.length ? String(fim) : null,
      };
    },

    async cidades() {
      return cidadesExemplo;
    },

    async editorias() {
      return editoriasExemplo;
    },

    async anuncios() {
      return [];
    },
  };
}
