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

function Banner({ anuncio: a }: { anuncio: Anuncio }) {
  const imagem = <img src={a.imagemUrl} alt={a.texto} width={a.largura} height={a.altura} loading="lazy" decoding="async" />;
  return a.link ? (
    <a href={a.link} rel="sponsored">
      {imagem}
    </a>
  ) : (
    imagem
  );
}

const minutoAtual = () => Math.floor(Date.now() / 60_000);

/**
 * Um espaço de anúncio. `espaco` numera os espaços do mesmo formato na página (0, 1, 2...): cada um mostra
 * um anunciante diferente, e o rodízio por minuto faz todos aparecerem o mesmo tempo. Sem anúncio, oferece o espaço.
 */
export async function Publicidade({ formato, espaco = 0 }: { formato: '300' | 'faixa'; espaco?: number }) {
  const posicao = formato === 'faixa' ? 'faixa' : 'lateral';
  const lista = (await dados.anuncios()).filter((a) => a.posicao === posicao);
  const quantos = Math.min(formato === 'faixa' ? 1 : 2, lista.length);
  const vez = Array.from({ length: quantos }, (_, i) => lista[(minutoAtual() + espaco * quantos + i) % lista.length]!);
  return (
    <aside className="publi" aria-label="Publicidade">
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
