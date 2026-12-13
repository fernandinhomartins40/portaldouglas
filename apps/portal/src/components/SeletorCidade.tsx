'use client';

import { useRouter } from 'next/navigation';
import { useState, useSyncExternalStore } from 'react';
import type { Ref } from '@/data';
import { gravarCidade, lerCidade } from '@/lib/cidade';

const VISIVEIS = 5;
const semInscricao = () => () => {};

export function SeletorCidade({ cidades }: { cidades: Ref[] }) {
  const router = useRouter();
  const doCookie = useSyncExternalStore(semInscricao, lerCidade, () => '');
  const [escolhida, setEscolhida] = useState<string | null>(null);
  const atual = escolhida ?? doCookie;

  function escolher(slug: string) {
    gravarCidade(slug);
    setEscolhida(slug);
    // O proxy lê o cookie e entrega a home da cidade.
    router.push('/');
    router.refresh();
  }

  const botao = (slug: string, nome: string) => (
    <button key={slug || 'regiao'} type="button" className="chip" aria-pressed={atual === slug} onClick={() => escolher(slug)}>
      {nome}
    </button>
  );
  const resto = cidades.slice(VISIVEIS);
  const atualNoResto = resto.find((c) => c.slug === atual);

  return (
    <nav aria-label="Escolha sua cidade" className="cidades">
      {botao('', 'Toda a região')}
      {cidades.slice(0, VISIVEIS).map((c) => botao(c.slug, c.nome))}
      {atualNoResto && botao(atualNoResto.slug, atualNoResto.nome)}
      {resto.length > 0 && (
        <details className="mais-cidades">
          <summary className="chip">Mais cidades</summary>
          <div className="mais-cidades-lista">{resto.filter((c) => c !== atualNoResto).map((c) => botao(c.slug, c.nome))}</div>
        </details>
      )}
    </nav>
  );
}
