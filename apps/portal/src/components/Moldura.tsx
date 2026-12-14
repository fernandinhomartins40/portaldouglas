import Link from 'next/link';
import { dados, type Anuncio, type Ref } from '@/data';
import { WHATSAPP_REDACAO, dataPorExtenso, linkWhatsApp } from '@/lib/formato';
import { MenuEditorias } from './MenuEditorias';
import { SeletorCidade } from './SeletorCidade';

export const linkAnuncie = () => linkWhatsApp('Olá! Quero anunciar no Portal Douglas.', WHATSAPP_REDACAO);
export const linkEnvie = () => linkWhatsApp('Olá! Tenho uma notícia para o Portal Douglas.', WHATSAPP_REDACAO);

export function Cabecalho({ cidades, editorias }: { cidades: Ref[]; editorias: Ref[] }) {
  return (
    <>
      <div className="barra-topo">
        <div className="conteiner">
          <span>{dataPorExtenso()}</span>
          <span className="espaco" />
          <Link href="/#app">Baixar o app</Link>
          <a href={linkAnuncie()}>Anuncie</a>
        </div>
      </div>
      <header className="cabecalho sobre-azul">
        <div className="conteiner cabecalho-linha">
          <Link href="/" className="logo" aria-label="Portal Douglas Souza, início">
            <img src="/logo-portal-douglas.png" alt="Portal Douglas Souza" width={268} height={60} />
          </Link>
          <SeletorCidade cidades={cidades} />
          <a href={linkEnvie()} className="botao branco envie">
            Envie sua notícia
          </a>
        </div>
        <div className="conteiner">
          <MenuEditorias editorias={editorias.filter((e) => e.slug !== 'publicidade')} />
        </div>
      </header>
    </>
  );
}

export function Rodape() {
  return (
    <footer className="rodape sobre-azul">
      <div className="conteiner">
        <p>Portal Douglas Souza. Notícias de Palmital, Laranjal, Pitanga, Guarapuava e região.</p>
        <nav aria-label="Rodapé">
          <a href={linkAnuncie()}>Anuncie</a>
          <a href={linkEnvie()}>WhatsApp da redação</a>
          <Link href="/falecimentos">Falecimentos</Link>
        </nav>
      </div>
    </footer>
  );
}

/** Campos que a API manda além do contrato antigo (segmentação e WhatsApp). */
export type AnuncioAlvo = Anuncio & { whatsapp?: string | null; cidades?: string[]; editorias?: string[] };

/** Vazio = todas; com alvo, só aparece em página daquela cidade/editoria. */
const servePara = (alvos: string[] | undefined, valor: string | undefined) => !alvos?.length || (!!valor && alvos.includes(valor));

function Banner({ anuncio: a }: { anuncio: AnuncioAlvo }) {
  const base = `/api/public/anuncios/${encodeURIComponent(a.slug)}`;
  const imagem = <img src={a.imagemUrl} alt={a.texto} width={a.largura} height={a.altura} loading="lazy" decoding="async" />;
  return (
    <>
      {a.link || a.whatsapp ? (
        // O clique passa pela API (conta e redireciona para o link ou wa.me).
        <a href={`${base}/clique`} rel="sponsored noopener" target={a.whatsapp || a.link?.startsWith('http') ? '_blank' : undefined}>
          {imagem}
        </a>
      ) : (
        imagem
      )}
      {/* Visualização contada pelo navegador, sem atrasar a página: pixel preguiçoso, só quando o anúncio chega perto da tela. */}
      <img src={`${base}/visto`} alt="" aria-hidden="true" width={1} height={1} loading="lazy" decoding="async" style={{ position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none' }} />
    </>
  );
}

const minutoAtual = () => Math.floor(Date.now() / 60_000);

/** Os anúncios de um espaço: um anunciante diferente por espaço, rodízio por minuto, artes do mesmo anunciante alternando. */
export function escolherAnuncios(
  todos: AnuncioAlvo[],
  o: { posicao: Anuncio['posicao']; quantos: number; espaco: number; minuto: number; cidade?: string | undefined; editoria?: string | undefined },
): AnuncioAlvo[] {
  const lista = todos.filter((a) => a.posicao === o.posicao && servePara(a.cidades, o.cidade) && servePara(a.editorias, o.editoria));
  const porAnunciante = [...Map.groupBy(lista, (a) => a.anunciante).values()];
  const quantos = Math.min(o.quantos, porAnunciante.length);
  return Array.from({ length: quantos }, (_, i) => {
    const volta = o.minuto + o.espaco * quantos + i;
    const artes = porAnunciante[volta % porAnunciante.length]!;
    // Cada volta completa pelos anunciantes troca a arte da vez.
    return artes[Math.floor(volta / porAnunciante.length) % artes.length]!;
  });
}

/**
 * Um espaço de anúncio. `espaco` numera os espaços do mesmo formato na página (0, 1, 2...): cada um mostra
 * um anunciante diferente, e o rodízio por minuto faz todos aparecerem o mesmo tempo. Anunciante com mais de uma
 * arte no formato alterna as artes. `cidade` e `editoria` (slugs) são da página, quando houver: anúncio segmentado
 * só aparece nelas. Sem anúncio, oferece o espaço.
 */
export async function Publicidade({
  formato,
  espaco = 0,
  cidade,
  editoria,
}: {
  formato: '300' | 'faixa';
  espaco?: number;
  cidade?: string;
  editoria?: string;
}) {
  const vez = escolherAnuncios(await dados.anuncios(), {
    posicao: formato === 'faixa' ? 'faixa' : 'lateral',
    quantos: formato === 'faixa' ? 1 : 2,
    espaco,
    minuto: minutoAtual(),
    cidade,
    editoria,
  });
  return (
    <aside className="publi" aria-label="Publicidade" style={{ position: 'relative' }}>
      <p className="publi-rotulo">Publicidade</p>
      {vez.length > 0 ? (
        <div className="publi-banners">
          {vez.map((a) => (
            <Banner key={a.slug} anuncio={a} />
          ))}
        </div>
      ) : (
        <div className={`publi-espaco publi-${formato}`}>
          <span>
            Espaço disponível para o seu anúncio. <a href={linkAnuncie()}>Anuncie aqui</a>
          </span>
        </div>
      )}
    </aside>
  );
}

/** Foto copiada para /midia/ tem versões de 800 e 400 px em webp; a do Blogger, o tamanho na URL. */
export const tamanho = (src: string, largura: number) =>
  src.startsWith('/midia/') ? (largura < 1600 ? src.replace(/\.[a-z0-9]+$/i, `-${largura <= 400 ? 400 : 800}.webp`) : src) : src.replace('/w1600/', `/w${largura}/`);

/** Capa da matéria ou o cinza do esboço quando não há foto. */
export function Capa({
  src,
  className = '',
  prioridade = false,
  largura = 1600,
}: {
  src: string | null;
  className?: string;
  prioridade?: boolean;
  /** Largura pedida ao servidor de imagens do Blogger: cartão pequeno não baixa foto de 1600 px. */
  largura?: number;
}) {
  if (!src) return <div className={`pic ${className}`} aria-hidden="true" />;
  // A capa ilustra o título ao lado; alt vazio evita repetir o título no leitor de tela.
  return (
    <img
      src={tamanho(src, largura)}
      alt=""
      className={`pic ${className}`}
      loading={prioridade ? 'eager' : 'lazy'}
      fetchPriority={prioridade ? 'high' : 'auto'}
      decoding="async"
    />
  );
}
