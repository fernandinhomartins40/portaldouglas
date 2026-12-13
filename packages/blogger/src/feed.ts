/** Formato JSON do feed público do Blogger (só os campos que usamos). */
export interface EntradaBlogger {
  id: { $t: string };
  published: { $t: string };
  updated: { $t: string };
  category?: { term: string }[];
  title: { $t: string };
  content?: { $t: string };
  summary?: { $t: string };
  link: { rel: string; href: string }[];
  media$thumbnail?: { url: string };
}

export interface RespostaFeed {
  feed: {
    entry?: EntradaBlogger[];
    openSearch$totalResults?: { $t: string };
  };
}

export interface OpcoesFeed {
  /** Padrão: https://www.portaldouglas.com.br */
  site?: string;
  /** 'default' traz o texto completo; 'summary' só o resumo. */
  tipo?: 'default' | 'summary';
  /** Máximo que o Blogger aceita é 150. */
  porPagina?: number;
  /** start-index inicial (1 = mais recente). */
  inicio?: number;
  /** Para depois de N posts. */
  limite?: number;
  /** Modo incremental: só posts publicados ou alterados a partir desta data. */
  desde?: Date;
  reqPorSegundo?: number;
  tentativas?: number;
  esperaBaseMs?: number;
  fetch?: typeof fetch;
  esperar?: (ms: number) => Promise<void>;
}

const pausa = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function urlDaPagina(op: OpcoesFeed, startIndex: number): string {
  const url = new URL(`/feeds/posts/${op.tipo ?? 'default'}`, op.site ?? 'https://www.portaldouglas.com.br');
  url.searchParams.set('alt', 'json');
  url.searchParams.set('max-results', String(op.porPagina ?? 150));
  url.searchParams.set('start-index', String(startIndex));
  if (op.desde) {
    // orderby=updated pega tanto post novo quanto post antigo editado.
    url.searchParams.set('orderby', 'updated');
    url.searchParams.set('updated-min', op.desde.toISOString());
  }
  return url.toString();
}

/**
 * Lê o feed página por página (start-index), com limite de requisições por segundo
 * e nova tentativa com espera progressiva em erro de rede, 429 e 5xx.
 */
export async function* lerFeed(op: OpcoesFeed = {}): AsyncGenerator<EntradaBlogger[]> {
  const doFetch = op.fetch ?? fetch;
  const esperar = op.esperar ?? pausa;
  const intervalo = 1000 / (op.reqPorSegundo ?? 2);
  const tentativas = op.tentativas ?? 5;
  const esperaBase = op.esperaBaseMs ?? 1000;
  let indice = op.inicio ?? 1;
  let entregues = 0;
  let ultima = -Infinity;

  while (op.limite === undefined || entregues < op.limite) {
    const url = urlDaPagina(op, indice);
    let dados: RespostaFeed | undefined;
    for (let t = 1; ; t++) {
      const falta = ultima + intervalo - Date.now();
      if (falta > 0) await esperar(falta);
      ultima = Date.now();
      let erro: string;
      try {
        const r = await doFetch(url, { headers: { accept: 'application/json' } });
        if (r.ok) {
          dados = (await r.json()) as RespostaFeed;
          break;
        }
        erro = `HTTP ${r.status}`;
        if (r.status !== 429 && r.status < 500) throw new Error(`feed do Blogger respondeu ${erro}: ${url}`);
      } catch (e) {
        if (e instanceof Error && e.message.startsWith('feed do Blogger')) throw e;
        erro = String(e);
      }
      if (t >= tentativas) throw new Error(`feed do Blogger falhou ${t} vezes (${erro}): ${url}`);
      await esperar(esperaBase * 2 ** (t - 1));
    }

    let entradas = dados.feed.entry ?? [];
    if (entradas.length === 0) return;
    indice += entradas.length;
    if (op.desde) {
      const desde = op.desde.getTime();
      entradas = entradas.filter((e) => new Date(e.updated.$t).getTime() >= desde);
    }
    if (op.limite !== undefined) entradas = entradas.slice(0, op.limite - entregues);
    entregues += entradas.length;
    if (entradas.length) yield entradas;
  }
}
