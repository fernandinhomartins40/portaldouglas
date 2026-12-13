import type { Metadata } from 'next';
import Link from 'next/link';
import { textoCursor } from '@/components/Lista';
import { Capa } from '@/components/Moldura';
import { dados } from '@/data';
import { quando } from '@/lib/formato';

// Lista com filtro e cursor na URL: sempre em runtime (o build não chama a API).
export const dynamic = 'force-dynamic';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export const metadata: Metadata = {
  title: 'Falecimentos',
  description: 'Notas de falecimento de Palmital e região, com velório e sepultamento.',
  alternates: { canonical: '/falecimentos' },
};

export default async function Falecimentos({ searchParams }: Props) {
  const sp = await searchParams;
  const cidades = await dados.cidades();
  const cidade = cidades.find((c) => c.slug === sp.cidade);
  const cursor = textoCursor(sp.cursor);
  const pagina = await dados.materias({ editoria: 'falecimentos', cidade: cidade?.slug, cursor });
  const base = cidade ? `/falecimentos?cidade=${cidade.slug}` : '/falecimentos';

  return (
    <main id="conteudo" className="conteiner pagina-lista">
      <header>
        <h1 className="hl">Falecimentos</h1>
        <nav aria-label="Filtrar por cidade" className="filtro-cidades">
          <Link href="/falecimentos" aria-current={!cidade ? 'page' : undefined}>
            Toda a região
          </Link>
          {cidades.map((c) => (
            <Link key={c.slug} href={`/falecimentos?cidade=${c.slug}`} aria-current={cidade?.slug === c.slug ? 'page' : undefined}>
              {c.nome}
            </Link>
          ))}
        </nav>
      </header>
      <div>
        {pagina.itens.length === 0 ? (
          <p className="cartao vazio">Nenhuma nota de falecimento{cidade ? ` em ${cidade.nome}` : ''}.</p>
        ) : (
          <ol className="lista-materias">
            {pagina.itens.map((m) => (
              <li key={m.id}>
                <article className="cartao obito">
                  <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
                    <div style={{ width: 72, flex: '0 0 72px' }}>
                      <Capa src={m.capaUrl} className="foto-obito" />
                    </div>
                    <div>
                      <h2>{m.titulo}</h2>
                      <p>{[m.cidade?.nome, `publicada ${quando(m.publicadaEm)}`].filter(Boolean).join(' · ')}</p>
                    </div>
                  </div>
                  <p>{m.resumo}</p>
                  <Link href={m.url} className="botao azul">
                    Ler a nota completa
                  </Link>
                </article>
              </li>
            ))}
          </ol>
        )}
        <nav className="paginacao" aria-label="Paginação">
          {cursor && (
            <Link className="botao contorno" href={base}>
              Voltar ao começo
            </Link>
          )}
          {pagina.proximo && (
            <Link className="botao azul" href={`${base}${cidade ? '&' : '?'}cursor=${encodeURIComponent(pagina.proximo)}`}>
              Ver notas mais antigas
            </Link>
          )}
        </nav>
        <p className="oferecido" style={{ textAlign: 'center' }}>
          Espaço disponível para patrocínio
        </p>
      </div>
    </main>
  );
}
