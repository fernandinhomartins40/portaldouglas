import { NextResponse, type NextRequest } from 'next/server';
import { COOKIE_CIDADE, slugValido } from '@/lib/cidade';

// A home é ISR sob demanda em /inicio/<cidade> ("regiao" = sem cidade): nada é gerado no build,
// então o build não chama a API. A cidade vem do cookie pd_cidade.
export function proxy(req: NextRequest) {
  const cidade = req.cookies.get(COOKIE_CIDADE)?.value;
  return NextResponse.rewrite(new URL(`/inicio/${slugValido(cidade) ? cidade : 'regiao'}`, req.url));
}

export const config = { matcher: '/' };
