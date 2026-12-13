import type { Metadata } from 'next';
import { PaginaHome } from '@/components/Home';
import { dados } from '@/data';

// Rota interna: o proxy reescreve "/" para cá ("regiao" quando não há cidade no cookie).
export const revalidate = 60;
export const generateStaticParams = async () => [];

export const metadata: Metadata = { alternates: { canonical: '/' } };

export default async function InicioCidade({ params }: { params: Promise<{ cidade: string }> }) {
  const { cidade: slug } = await params;
  const cidade = (await dados.cidades()).find((c) => c.slug === slug) ?? null;
  return <PaginaHome home={await dados.home(cidade?.slug)} cidade={cidade} />;
}
