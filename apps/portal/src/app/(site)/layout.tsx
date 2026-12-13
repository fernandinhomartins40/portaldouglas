import { Cabecalho } from '@/components/Moldura';
import { dados } from '@/data';

export default async function LayoutSite({ children }: { children: React.ReactNode }) {
  const [cidades, editorias] = await Promise.all([dados.cidades(), dados.editorias()]);
  return (
    <>
      <Cabecalho cidades={cidades} editorias={editorias} />
      {children}
    </>
  );
}
