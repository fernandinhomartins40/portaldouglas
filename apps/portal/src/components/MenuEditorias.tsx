'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Ref } from '@/data';

export const hrefEditoria = (slug: string) => (slug === 'falecimentos' ? '/falecimentos' : `/editoria/${slug}`);

export function MenuEditorias({ editorias }: { editorias: Ref[] }) {
  const atual = usePathname();
  return (
    <nav aria-label="Editorias" className="editorias">
      {editorias.map((e) => {
        const href = hrefEditoria(e.slug);
        return (
          <Link key={e.slug} href={href} aria-current={atual === href ? 'page' : undefined}>
            {e.nome}
          </Link>
        );
      })}
    </nav>
  );
}
