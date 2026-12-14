import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../api';
import { mensagem, useAnunciantes } from './dados';
import { dataBr, hoje, numero, reais, somarDias, taxaCliques, urlRelatorio } from './logica';
import type { Relatorio } from './tipos';

export function TelaRelatorio() {
  const anunciantes = useAnunciantes();
  const [id, setId] = useState('');
  const [de, setDe] = useState(somarDias(hoje(), -29));
  const [ate, setAte] = useState(hoje());
  const r = useQuery({
    queryKey: ['anuncios', 'relatorio', id, de, ate],
    queryFn: () => api<Relatorio>(urlRelatorio(Number(id), de, ate)),
    enabled: !!id && de <= ate,
  });
  const maior = Math.max(1, ...(r.data?.dias.map((d) => d.visualizacoes) ?? []));

  return (
    <>
      <div className="an-topo">
        <h1 className="hl">Relatório do anunciante</h1>
        {r.data && (
          <a className="botao primario" href={urlRelatorio(Number(id), de, ate, true)} download>
            Baixar PDF
          </a>
        )}
      </div>
      <div className="an-filtros">
        <label className="campo an-largo">
          Anunciante
          <select className="fld" value={id} onChange={(e) => setId(e.target.value)}>
            <option value="">Escolha…</option>
            {anunciantes.data?.map((a) => (
              <option key={a.id} value={a.id}>
                {a.nome}
              </option>
            ))}
          </select>
        </label>
        <label className="campo">
          De
          <input className="fld" type="date" value={de} max={ate} onChange={(e) => setDe(e.target.value)} />
        </label>
        <label className="campo">
          Até
          <input className="fld" type="date" value={ate} min={de} onChange={(e) => setAte(e.target.value)} />
        </label>
      </div>
      {!id && <p className="vazio">Escolha o anunciante para ver os números.</p>}
      {r.isFetching && !r.data && <p className="carregando">Carregando…</p>}
      {r.isError && <p className="erro">{mensagem(r.error)}</p>}
      {r.data && (
        <>
          <div className="an-numeros">
            <div>
              <strong>{numero(r.data.total.visualizacoes)}</strong>
              <span>visualizações</span>
            </div>
            <div>
              <strong>{numero(r.data.total.cliques)}</strong>
              <span>cliques</span>
            </div>
            <div>
              <strong>{taxaCliques(r.data.total.cliques, r.data.total.visualizacoes)}</strong>
              <span>taxa de cliques</span>
            </div>
            <div>
              <strong>{reais(r.data.totalPagoCentavos)}</strong>
              <span>pago no período</span>
            </div>
          </div>

          <section className="card an-bloco">
            <h2>Visualizações por dia</h2>
            {r.data.dias.length === 0 ? (
              <p className="vazio">Nenhuma visualização neste período.</p>
            ) : (
              <ol className="an-barras">
                {r.data.dias.map((d) => (
                  <li key={d.dia}>
                    <span className="an-barras-dia">{dataBr(d.dia).slice(0, 5)}</span>
                    <span className="an-barras-trilho">
                      <span className="an-barras-barra" style={{ width: `${(d.visualizacoes / maior) * 100}%` }} />
                    </span>
                    <span className="an-barras-valor">
                      {numero(d.visualizacoes)} · {numero(d.cliques)} {d.cliques === 1 ? 'clique' : 'cliques'}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section className="card an-bloco">
            <h2>Por anúncio</h2>
            <table className="an-tabela">
              <thead>
                <tr>
                  <th>Anúncio</th>
                  <th>Visualizações</th>
                  <th>Cliques</th>
                  <th>Taxa</th>
                </tr>
              </thead>
              <tbody>
                {r.data.anuncios.map((a) => (
                  <tr key={a.slug}>
                    <td>
                      {a.posicao === 'faixa' ? 'Faixa' : 'Lateral'}: {a.texto.slice(0, 70)}
                    </td>
                    <td>{numero(a.visualizacoes)}</td>
                    <td>{numero(a.cliques)}</td>
                    <td>{taxaCliques(a.cliques, a.visualizacoes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="card an-bloco">
            <h2>Cobranças</h2>
            {r.data.cobrancas.length === 0 ? (
              <p className="vazio">Nenhuma cobrança neste período.</p>
            ) : (
              <table className="an-tabela">
                <thead>
                  <tr>
                    <th>Período</th>
                    <th>Valor</th>
                    <th>Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {r.data.cobrancas.map((c) => (
                    <tr key={c.id}>
                      <td>
                        {dataBr(c.inicio)} a {dataBr(c.fim)}
                      </td>
                      <td>{reais(c.valorCentavos)}</td>
                      <td>{c.status === 'paga' ? `Paga em ${dataBr(c.pagaEm)}` : c.status === 'pendente' ? 'Aguardando' : 'Cancelada'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}
    </>
  );
}
