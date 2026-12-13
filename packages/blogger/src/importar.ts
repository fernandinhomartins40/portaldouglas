import { appendFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { lerFeed, type OpcoesFeed } from './feed.js';
import { relatorioNaoMapeados, tabelaPadrao, type TabelaMarcadores } from './marcadores.js';
import { normalizarPost, type PostImportado } from './normalizar.js';

/** Onde os posts vão parar. O worker implementa com o banco (upsert por bloggerId). */
export interface Destino {
  salvar(posts: PostImportado[]): Promise<void>;
}

export interface ResultadoImportacao {
  importados: number;
  falhas: { bloggerId: string; erro: string }[];
  naoMapeados: { marcador: string; contagem: number }[];
}

export type OpcoesImportacao = Omit<OpcoesFeed, 'desde'> & { tabela?: TabelaMarcadores };

async function importar(destino: Destino, op: OpcoesFeed & { tabela?: TabelaMarcadores }): Promise<ResultadoImportacao> {
  const tabela = op.tabela ?? tabelaPadrao;
  const resultado: ResultadoImportacao = { importados: 0, falhas: [], naoMapeados: [] };
  const marcadores: { marcadores: string[] }[] = [];
  for await (const pagina of lerFeed(op)) {
    const posts: PostImportado[] = [];
    for (const e of pagina) {
      // Um post estranho não pode derrubar a importação dos outros 19 mil.
      try {
        posts.push(normalizarPost(e, tabela));
      } catch (err) {
        resultado.falhas.push({ bloggerId: e.id?.$t ?? '?', erro: String(err) });
      }
    }
    if (posts.length) await destino.salvar(posts);
    resultado.importados += posts.length;
    for (const p of posts) marcadores.push({ marcadores: p.marcadores });
  }
  resultado.naoMapeados = relatorioNaoMapeados(marcadores, tabela);
  return resultado;
}

/** Importa o blog inteiro (ou até op.limite posts), do mais recente para o mais antigo. */
export function importarTudo(destino: Destino, op: OpcoesImportacao = {}): Promise<ResultadoImportacao> {
  return importar(destino, op);
}

/** Só posts publicados ou alterados desde a data (para rodar a cada poucos minutos). */
export function importarNovos(destino: Destino, desde: Date, op: OpcoesImportacao = {}): Promise<ResultadoImportacao> {
  return importar(destino, { ...op, desde });
}

/** Destino de teste manual: um post por linha em JSON. */
export function destinoJsonl(caminho: string): Destino {
  let pronto: Promise<unknown> | null = null;
  return {
    async salvar(posts) {
      pronto ??= mkdir(dirname(caminho), { recursive: true });
      await pronto;
      await appendFile(caminho, posts.map((p) => JSON.stringify(p)).join('\n') + '\n', 'utf8');
    },
  };
}
