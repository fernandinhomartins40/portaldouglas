import type { Metadata, Viewport } from 'next';
import { Archivo, Literata } from 'next/font/google';
import { cssVariaveis, cores } from '@pd/tokens';
import { Rodape } from '@/components/Moldura';
import { NOME_SITE, SITE_URL } from '@/lib/formato';
import './globals.css';

const archivo = Archivo({
  subsets: ['latin'],
  style: ['normal', 'italic'],
  axes: ['wdth'],
  variable: '--f-archivo',
  display: 'swap',
});
const literata = Literata({ subsets: ['latin'], variable: '--f-literata', display: 'swap' });

const descricao = 'Notícias de Palmital, Laranjal, Pitanga, Guarapuava e região: plantão policial, política, saúde, falecimentos e mais.';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: `${NOME_SITE}: notícias de Palmital e região`, template: `%s | ${NOME_SITE}` },
  description: descricao,
  alternates: { canonical: '/' },
  openGraph: { type: 'website', siteName: NOME_SITE, locale: 'pt_BR', images: ['/logo-portal-douglas.png'] },
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = { themeColor: cores.azul };

// Sem busca de dados aqui: o build não pode chamar a API (a 404 raiz é gerada no build).
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${archivo.variable} ${literata.variable}`}>
      <head>
        <style dangerouslySetInnerHTML={{ __html: cssVariaveis() }} />
      </head>
      <body>
        <a className="pular" href="#conteudo">
          Pular para o conteúdo
        </a>
        {children}
        <Rodape />
      </body>
    </html>
  );
}
