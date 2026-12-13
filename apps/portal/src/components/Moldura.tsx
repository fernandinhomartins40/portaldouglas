import Link from 'next/link';
import type { Ref } from '@/data';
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

export function Publicidade({ formato }: { formato: '300' | 'faixa' }) {
  return (
    <aside className="publi" aria-label="Publicidade">
      <p className="publi-rotulo">Publicidade</p>
      <div className={`publi-espaco publi-${formato}`}>
        <span>
          Espaço disponível para o seu anúncio. <a href={linkAnuncie()}>Anuncie aqui</a>
        </span>
      </div>
    </aside>
  );
}

/** Capa da matéria ou o cinza do esboço quando não há foto. */
export function Capa({ src, className = '', prioridade = false }: { src: string | null; className?: string; prioridade?: boolean }) {
  if (!src) return <div className={`pic ${className}`} aria-hidden="true" />;
  // A capa ilustra o título ao lado; alt vazio evita repetir o título no leitor de tela.
  return (
    <img
      src={src}
      alt=""
      className={`pic ${className}`}
      loading={prioridade ? 'eager' : 'lazy'}
      fetchPriority={prioridade ? 'high' : 'auto'}
      decoding="async"
    />
  );
}
