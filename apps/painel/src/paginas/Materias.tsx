import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api';
import { useOpcoes } from '../opcoes';
import type { Lista } from '../tipos';
import { formatarData, ROTULO_STATUS } from '../util';

const FILTROS = ['busca', 'status', 'cidade', 'editoria'] as const;

export function Materias() {
  const [params, setParams] = useSearchParams();
  const { cidades, editorias } = useOpcoes();
  const pagina = Math.max(1, Number(params.get('pagina')) || 1);
  const [busca, setBusca] = useState(params.get('busca') ?? '');

  const consulta = new URLSearchParams();
  for (const f of FILTROS) if (params.get(f)) consulta.set(f, params.get(f)!);
  consulta.set('pagina', String(pagina));
  const lista = useQuery({
    queryKey: ['materias', consulta.toString()],
    queryFn: () => api<Lista>(`/api/redacao/materias?${consulta}`),
    placeholderData: keepPreviousData,
  });

  /** Mudar um filtro volta para a página 1. */
  const filtrar = (nome: string, valor: string) => {
    const p = new URLSearchParams(params);
    if (valor) p.set(nome, valor);
    else p.delete(nome);
    p.delete('pagina');
    setParams(p);
  };
  const irPara = (n: number) => {
    const p = new URLSearchParams(params);
    p.set('pagina', String(n));
    setParams(p);
    window.scrollTo({ top: 0 });
  };
  const paginas = lista.data ? Math.max(1, Math.ceil(lista.data.total / lista.data.porPagina)) : 1;

  return (
    <>
      <div className="cabecalho-pagina">
        <h1 className="hl">Matérias</h1>
        {lista.data && <p className="meta">{lista.data.total.toLocaleString('pt-BR')} encontradas</p>}
      </div>

      <form
        className="filtros card"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          filtrar('busca', busca.trim());
        }}
      >
        <label className="campo busca">
          Buscar pelo título
          <span className="busca-linha">
            <input className="fld" type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Ex.: acidente na PR-466" />
            <button className="botao primario">Buscar</button>
          </span>
        </label>
        <label className="campo">
          Situação
          <select className="fld" value={params.get('status') ?? ''} onChange={(e) => filtrar('status', e.target.value)}>
            <option value="">Todas</option>
            <option value="publicada">Publicadas</option>
            <option value="agendada">Agendadas</option>
            <option value="rascunho">Rascunhos</option>
          </select>
        </label>
        <label className="campo">
          Cidade
          <select className="fld" value={params.get('cidade') ?? ''} onChange={(e) => filtrar('cidade', e.target.value)}>
            <option value="">Todas</option>
            {cidades.map((c) => (
              <option key={c.slug} value={c.slug}>{c.nome}</option>
            ))}
          </select>
        </label>
        <label className="campo">
          Editoria
          <select className="fld" value={params.get('editoria') ?? ''} onChange={(e) => filtrar('editoria', e.target.value)}>
            <option value="">Todas</option>
            {editorias.map((c) => (
              <option key={c.slug} value={c.slug}>{c.nome}</option>
            ))}
          </select>
        </label>
      </form>

      {lista.isPending && <p className="carregando">Carregando as matérias…</p>}
      {lista.error && <p className="erro" role="alert">{lista.error.message}</p>}
      {lista.data?.itens.length === 0 && <p className="vazio">Nenhuma matéria com esses filtros.</p>}

      {!!lista.data?.itens.length && (
        <ul className="lista card" aria-busy={lista.isFetching}>
          {lista.data.itens.map((m) => (
            <li key={m.id}>
              <Link to={m.falecimento ? `/falecimentos/${m.id}` : `/materias/${m.id}`} className="item">
                {m.capaUrl ? <img src={m.capaUrl} alt="" loading="lazy" className="item-capa" /> : <span className="item-capa vazia" />}
                <span className="item-texto">
                  <span className="item-titulo">{m.titulo}</span>
                  <span className="item-meta">
                    <span className={`selo ${m.status}`}>{ROTULO_STATUS[m.status]}</span>
                    {m.plantao && <span className="selo plantao">Plantão</span>}
                    {m.patrocinada && <span className="selo publi">Patrocinada</span>}
                    <span>{[m.cidade, m.editoria].filter(Boolean).join(' · ')}</span>
                    <span>{formatarData(m.publicadaEm ?? m.atualizadaEm)}</span>
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {lista.data && paginas > 1 && (
        <nav className="paginacao" aria-label="Páginas">
          <button className="botao" disabled={pagina <= 1} onClick={() => irPara(pagina - 1)}>
            Anterior
          </button>
          <span>
            Página {pagina} de {paginas.toLocaleString('pt-BR')}
          </span>
          <button className="botao" disabled={pagina >= paginas} onClick={() => irPara(pagina + 1)}>
            Próxima
          </button>
        </nav>
      )}
    </>
  );
}
