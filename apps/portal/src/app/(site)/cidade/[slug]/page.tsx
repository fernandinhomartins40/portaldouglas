import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PaginaLista, textoCursor } from '@/components/Lista';
import { dados } from '@/data';

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const achar = async (slug: string) => (await dados.cidades()).find((c) => c.slug === slug);

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { slug } = await params;
  const cid = await achar(slug);
  if (!cid) return {};
  const cursor = textoCursor((await searchParams).cursor);
  return {
    title: `Notícias de ${cid.nome}`,
    description: `Tudo o que acontece em ${cid.nome}: plantão, política, saúde e mais.`,
    alternates: { canonical: `/cidade/${slug}${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}` },
  };
}

export default async function Cidade({ params, searchParams }: Props) {
  const { slug } = await params;
  const cid = await achar(slug);
  if (!cid) notFound();
  const cursor = textoCursor((await searchParams).cursor);
  const pagina = await dados.materias({ cidade: slug, cursor });
  return <PaginaLista titulo={`Notícias de ${cid.nome}`} caminho={`/cidade/${slug}`} pagina={pagina} cursor={cursor} cidade={slug} />;
}
