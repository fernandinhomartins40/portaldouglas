import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { CapaVideo } from '@/components/CapaVideo';
import { Capa, Publicidade } from '@/components/Moldura';
import { dados, type Materia } from '@/data';
import {
  NOME_SITE,
  WHATSAPP_REDACAO,
  dividirCorpo, separarVideo,
  duracaoAudio,
  linkWhatsApp,
  partesDaMateria,
  quando,
  urlAbsoluta,
} from '@/lib/formato';

export const revalidate = 300;
export const generateStaticParams = async () => [];

type Props = { params: Promise<{ ano: string; mes: string; slug: string }> };

const carregar = cache(async (p: Props['params']): Promise<Materia | null> => {
  const { ano, mes, slug } = await p;
  const partes = partesDaMateria(ano, mes, slug);
  return partes ? dados.materia(partes.ano, partes.mes, partes.slug) : null;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const m = await carregar(params);
  if (!m) return {};
  const imagens = m.capaUrl ? [m.capaUrl] : undefined;
  return {
    title: m.titulo,
    description: m.resumo,
    alternates: { canonical: m.url },
    openGraph: {
      type: 'article',
      title: m.titulo,
      description: m.resumo,
      url: m.url,
      images: imagens,
      publishedTime: m.publicadaEm,
      modifiedTime: m.atualizadaEm,
      section: m.editoria.nome,
      tags: m.tags,
    },
    twitter: { card: 'summary_large_image', title: m.titulo, description: m.resumo, images: imagens },
  };
}

function jsonLd(m: Materia) {
  const dados = {
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    headline: m.titulo,
    description: m.resumo,
    image: m.capaUrl ? [m.capaUrl] : undefined,
    datePublished: m.publicadaEm,
    dateModified: m.atualizadaEm,
    articleSection: m.editoria.nome,
    keywords: m.tags.join(', ') || undefined,
    author: [{ '@type': 'Person', name: m.autor.nome }],
    publisher: {
      '@type': 'Organization',
      name: NOME_SITE,
      logo: { '@type': 'ImageObject', url: urlAbsoluta('/logo-portal-douglas.png') },
    },
    mainEntityOfPage: urlAbsoluta(m.url),
  };
  // Escapa "<" para o texto não fechar a tag <script>.
  return JSON.stringify(dados).replace(/</g, '\\u003c');
}

export default async function PaginaMateria({ params }: Props) {
  const m = await carregar(params);
  if (!m) notFound();

  const relacionadas = (
    await dados.materias(m.cidade ? { cidade: m.cidade.slug } : { editoria: m.editoria.slug })
  ).itens
    .filter((r) => r.id !== m.id && !r.patrocinada)
    .slice(0, 4);
  // corpoHtml chega sanitizado pela API (importador do Blogger / painel); aqui só é exibido.
  const { video, chamada, corpo } = separarVideo(m.corpoHtml);
  const [antes, resto] = dividirCorpo(corpo);
  const [meio, fim] = dividirCorpo(resto, 4);
  const atualizada = m.atualizadaEm !== m.publicadaEm;
  const urgente = m.plantao || m.editoria.slug === 'plantao-policial';

  return (
    <main id="conteudo" className="materia-pagina">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(m) }} />
      <article className="materia">
        <p className={`chapeu${urgente ? ' urgente' : ''}`} style={{ margin: 0 }}>
          {m.patrocinada ? 'Informação publicitária' : [m.editoria.nome, m.cidade?.nome].filter(Boolean).join(' · ')}
        </p>
        <h1 className="hl">{m.titulo}</h1>
        <p className="autor">
          Por {m.autor.nome} · <time dateTime={m.publicadaEm}>{quando(m.publicadaEm)}</time>
          {atualizada && (
            <>
              {' '}
              · atualizada <time dateTime={m.atualizadaEm}>{quando(m.atualizadaEm)}</time>
            </>
          )}
        </p>
        {video ? (
          <CapaVideo video={video} chamada={chamada}>
            <Capa src={m.capaUrl} className="capa" prioridade />
          </CapaVideo>
        ) : (
          m.capaUrl && <Capa src={m.capaUrl} className="capa" prioridade />
        )}
        {/* Só a interface: o áudio por IA entra numa próxima etapa. */}
        <button type="button" className="botao contorno ouvir" disabled aria-describedby="ouvir-nota">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M7 4l13 8-13 8z" />
          </svg>
          Ouvir a matéria · {duracaoAudio(m.corpoHtml)}
        </button>
        <span id="ouvir-nota" className="sr-only">
          Em breve
        </span>
        <div className="corpo" dangerouslySetInnerHTML={{ __html: antes }} />
        {!m.patrocinada && <Publicidade formato="faixa" />}
        {meio && <div className="corpo" dangerouslySetInnerHTML={{ __html: meio }} />}
        {/* Segunda faixa só em texto longo, sempre entre parágrafos. */}
        {!m.patrocinada && fim && <Publicidade formato="faixa" espaco={1} />}
        {fim && <div className="corpo" dangerouslySetInnerHTML={{ __html: fim }} />}
        {m.tags.length > 0 && (
          <ul className="tags" aria-label="Assuntos">
            {m.tags.map((t) => (
              <li key={t}>
                <span className="tags-item">{t}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="acoes">
          <a className="zap" href={linkWhatsApp(`${m.titulo} ${urlAbsoluta(m.url)}`)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M4 20l1.5-4A8 8 0 1112 20a8 8 0 01-4-1z" />
            </svg>
            Mandar no WhatsApp
          </a>
          <a className="info" href={linkWhatsApp(`Tenho informação sobre: ${m.titulo} ${urlAbsoluta(m.url)}`, WHATSAPP_REDACAO)}>
            Tenho informação
          </a>
        </div>
      </article>
      {relacionadas.length > 0 && (
        <section aria-labelledby="rel" className="cartao relacionadas">
          <h2 id="rel" className="hl">
            {m.cidade ? `Mais de ${m.cidade.nome}` : `Mais de ${m.editoria.nome}`}
          </h2>
          <ul className="lista-links">
            {relacionadas.map((r) => (
              <li key={r.id}>
                <Link href={r.url}>{r.titulo}</Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
