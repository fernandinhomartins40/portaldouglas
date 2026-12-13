import { dados } from '@/data';
import { ultimas48h, xmlNoticias } from '@/lib/noticias';

// Gerado em runtime (o build não chama a API); os fetches ficam no cache de dados por 60 s.
export const dynamic = 'force-dynamic';

export async function GET() {
  return new Response(xmlNoticias(await ultimas48h(dados)), {
    headers: { 'content-type': 'application/xml; charset=utf-8' },
  });
}
