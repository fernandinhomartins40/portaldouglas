import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { PaginaLista, textoCursor } from '@/components/Lista';
import { dados } from '@/data';

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const achar = async (slug: string) => (await dados.editorias()).find((e) => e.slug === slug);

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { slug } = await params;
  const ed = await achar(slug);
  if (!ed) return {};
  const cursor = textoCursor((await searchParams).cursor);
  return {
    title: ed.nome,
    description: `Últimas notícias de ${ed.nome} em Palmital e região.`,
    alternates: { canonical: `/editoria/${slug}${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}` },
  };
}

export default async function Editoria({ params, searchParams }: Props) {
  const { slug } = await params;
  if (slug === 'falecimentos') redirect('/falecimentos');
  const ed = await achar(slug);
  if (!ed) notFound();
  const cursor = textoCursor((await searchParams).cursor);
  const pagina = await dados.materias({ editoria: slug, cursor });
  return <PaginaLista titulo={ed.nome} caminho={`/editoria/${slug}`} pagina={pagina} cursor={cursor} editoria={slug} />;
}
