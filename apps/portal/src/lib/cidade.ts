export const COOKIE_CIDADE = 'pd_cidade';
export function lerCidade(): string {
  const m = new RegExp(`(?:^|; )${COOKIE_CIDADE}=([^;]*)`).exec(document.cookie);
  return m?.[1] ? decodeURIComponent(m[1]) : '';
}

/** Vazio = toda a região (apaga o cookie). */
export function gravarCidade(slug: string) {
  document.cookie = slug
    ? `${COOKIE_CIDADE}=${encodeURIComponent(slug)}; path=/; max-age=31536000; samesite=lax`
    : `${COOKIE_CIDADE}=; path=/; max-age=0; samesite=lax`;
}

export const slugValido = (s: string | undefined): s is string => !!s && /^[a-z0-9-]{1,60}$/.test(s);
