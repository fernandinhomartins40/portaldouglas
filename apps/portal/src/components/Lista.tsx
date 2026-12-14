import Link from 'next/link';
import { Fragment } from 'react';
import type { Pagina } from '@/data';
import { quando } from '@/lib/formato';
import { Capa, Publicidade } from './Moldura';

/** Página de lista com paginação por cursor ("?cursor=" vem da API). */
export function PaginaLista({
  titulo,
  caminho,
  pagina,
  cursor,
  filtros,
}: {
  titulo: string;
  caminho: string;
  pagina: Pagina;
  cursor?: string;
  filtros?: React.ReactNode;
}) {
  return (
    <main id="conteudo" className="conteiner pagina-lista">
      <header>
        <h1 className="hl">{titulo}</h1>
        {filtros}
      </header>
      <div>
        {pagina.itens.length === 0 ? (
          <p className="cartao vazio">Ainda não há notícias aqui.</p>
        ) : (
          <ol className="lista-materias">
            {pagina.itens.map((m, i) => (
              <Fragment key={m.id}>
              <li className="cartao item-lista">
                <Link href={m.url}>
                  <Capa src={m.capaUrl} largura={400} />
                  <div>
                    {m.patrocinada && <p className="publi-rotulo">Informação publicitária</p>}
                    <h2 className="hl">{m.titulo}</h2>
                    <p className="sum">{m.resumo}</p>
                    <time dateTime={m.publicadaEm}>
                      {[m.cidade?.nome, quando(m.publicadaEm)].filter(Boolean).join(' · ')}
                    </time>
                  </div>
                </Link>
              </li>
              {/* Uma faixa a cada 5 notícias, nunca no fim da lista. */}
              {i % 5 === 4 && i < pagina.itens.length - 1 && (
                <li>
                  <Publicidade formato="faixa" espaco={(i + 1) / 5 - 1} />
                </li>
              )}
              </Fragment>
            ))}
          </ol>
        )}
        <nav className="paginacao" aria-label="Paginação">
          {cursor && (
            <Link className="botao contorno" href={caminho}>
              Voltar ao começo
            </Link>
          )}
          {pagina.proximo && (
            <Link className="botao azul" href={`${caminho}${caminho.includes('?') ? '&' : '?'}cursor=${encodeURIComponent(pagina.proximo)}`}>
              Ver notícias mais antigas
            </Link>
          )}
        </nav>
      </div>
      <Publicidade formato="300" />
    </main>
  );
}

export const textoCursor = (v: string | string[] | undefined) => (typeof v === 'string' && v.length <= 200 ? v : undefined);
