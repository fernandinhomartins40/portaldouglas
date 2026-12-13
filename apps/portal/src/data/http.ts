import type { Anuncio, FiltroMaterias, Home, Materia, Pagina, PortalData, Ref } from './tipos';

export class ErroApi extends Error {
  constructor(
    readonly status: number,
    caminho: string,
  ) {
    super(`API respondeu ${status} em ${caminho}`);
  }
}

export function criarDadosHttp(
  base = process.env.PORTAL_API_URL ?? 'http://localhost:3000',
  // Cache de dados do Next; as páginas definem o revalidate delas.
  revalidar = 60,
): PortalData {
  async function get<T>(caminho: string): Promise<T | null> {
    const resp = await fetch(base.replace(/\/$/, '') + caminho, {
      headers: { accept: 'application/json' },
      next: { revalidate: revalidar },
    });
    if (resp.status === 404) return null;
    if (!resp.ok) throw new ErroApi(resp.status, caminho);
    return (await resp.json()) as T;
  }
  async function obrigatorio<T>(caminho: string): Promise<T> {
    const r = await get<T>(caminho);
    if (r === null) throw new ErroApi(404, caminho);
    return r;
  }
  const q = (params: Record<string, string | undefined>) => {
    const s = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) s.set(k, v);
    const t = s.toString();
    return t ? `?${t}` : '';
  };
  const e = encodeURIComponent;

  return {
    // Cidade desconhecida responde 404: cai para a home da região.
    home: async (cidade) =>
      (cidade ? await get<Home>(`/api/public/home${q({ cidade })}`) : null) ??
      obrigatorio<Home>('/api/public/home'),
    materia: (ano, mes, slug) => get<Materia>(`/api/public/materias/${e(ano)}/${e(mes)}/${e(slug)}`),
    materias: (f: FiltroMaterias) =>
      obrigatorio<Pagina>(
        `/api/public/materias${q({ cidade: f.cidade, editoria: f.editoria, tag: f.tag, cursor: f.cursor })}`,
      ),
    cidades: () => obrigatorio<Ref[]>('/api/public/cidades'),
    editorias: () => obrigatorio<Ref[]>('/api/public/editorias'),
    anuncios: () =>
      get<Anuncio[]>('/api/public/anuncios').then(
        (l) => l ?? [],
        (erro) => {
          console.error('anúncios indisponíveis', erro);
          return [];
        },
      ),
  };
}
