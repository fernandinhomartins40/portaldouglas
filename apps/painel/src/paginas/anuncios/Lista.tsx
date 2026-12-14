import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { api } from '../../api';
import { mensagem, useAnuncios } from './dados';
import { dataBr, ESPACOS, hoje, numero, situacao, somarDias, taxaCliques } from './logica';
import type { Anuncio, Posicao } from './tipos';

/** Corpo do PUT a partir de um anúncio da lista (para ligar/desligar sem abrir o formulário). */
export const corpoDoAnuncio = (a: Anuncio) => ({
  anuncianteId: a.anuncianteId,
  texto: a.texto,
  imagemUrl: a.imagemUrl,
  largura: a.largura,
  altura: a.altura,
  link: a.link,
  whatsapp: a.whatsapp,
  posicao: a.posicao,
  tipo: a.tipo,
  cidades: a.cidades,
  editorias: a.editorias,
  inicio: a.inicio,
  fim: a.fim,
  ordem: a.ordem,
  ativo: a.ativo,
});

export function ListaAnuncios() {
  const [de, setDe] = useState(somarDias(hoje(), -29));
  const [ate, setAte] = useState(hoje());
  const [posicao, setPosicao] = useState<Posicao | ''>('');
  const lista = useAnuncios(de, ate);
  const qc = useQueryClient();
  const alternar = useMutation({
    mutationFn: (a: Anuncio) => api(`/api/anuncios/${a.id}`, { method: 'PUT', body: JSON.stringify({ ...corpoDoAnuncio(a), ativo: !a.ativo }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['anuncios'] }),
  });

  const itens = (lista.data?.itens ?? []).filter((a) => !posicao || a.posicao === posicao);
  const total = itens.reduce((t, a) => ({ v: t.v + a.visualizacoes, c: t.c + a.cliques }), { v: 0, c: 0 });
  const noAr = itens.filter((a) => situacao(a, lista.data?.periodoEleitoral ?? null).tom === 'ok').length;
  const eleitoral = lista.data?.periodoEleitoral;

  return (
    <>
      <div className="an-topo">
        <h1 className="hl">Anúncios</h1>
        <Link to="/anuncios/novo" className="botao primario">
          + Novo anúncio
        </Link>
      </div>

      {eleitoral && (
        <p className="an-aviso" role="status">
          Período eleitoral ({eleitoral.nome}) até {dataBr(eleitoral.fim)}: publicidade institucional está fora do ar e não pode ser ativada.
        </p>
      )}

      <div className="an-filtros">
        <label className="campo">
          De
          <input className="fld" type="date" value={de} max={ate} onChange={(e) => setDe(e.target.value)} />
        </label>
        <label className="campo">
          Até
          <input className="fld" type="date" value={ate} min={de} onChange={(e) => setAte(e.target.value)} />
        </label>
        <label className="campo">
          Formato
          <select className="fld" value={posicao} onChange={(e) => setPosicao(e.target.value as Posicao | '')}>
            <option value="">Todos</option>
            <option value="faixa">Faixa</option>
            <option value="lateral">Lateral</option>
          </select>
        </label>
      </div>

      <div className="an-numeros">
        <div>
          <strong>{numero(noAr)}</strong>
          <span>no ar agora</span>
        </div>
        <div>
          <strong>{numero(total.v)}</strong>
          <span>visualizações no período</span>
        </div>
        <div>
          <strong>{numero(total.c)}</strong>
          <span>cliques no período</span>
        </div>
        <div>
          <strong>{taxaCliques(total.c, total.v)}</strong>
          <span>taxa de cliques</span>
        </div>
      </div>

      {lista.isPending && <p className="carregando">Carregando…</p>}
      {lista.isError && <p className="erro">{mensagem(lista.error)}</p>}
      {alternar.isError && <p className="erro" role="alert">{mensagem(alternar.error)}</p>}
      {lista.data && itens.length === 0 && <p className="vazio">Nenhum anúncio cadastrado ainda.</p>}

      <ul className="an-lista">
        {itens.map((a) => {
          const s = situacao(a, eleitoral ?? null);
          return (
            <li key={a.id} className="an-item">
              <img src={a.imagemUrl} alt="" className={`an-mini an-mini-${a.posicao}`} loading="lazy" />
              <div className="an-item-texto">
                <Link to={`/anuncios/${a.id}`} className="an-item-nome">
                  {a.anunciante}
                </Link>
                <span className="meta">
                  {ESPACOS[a.posicao].nome.split(' (')[0]}
                  {a.tipo === 'institucional' && ' · Institucional'}
                  {(a.cidades.length > 0 || a.editorias.length > 0) && ' · Segmentado'}
                </span>
                <span className={`an-selo an-selo-${s.tom}`}>{s.texto}</span>
              </div>
              <dl className="an-item-numeros">
                <div>
                  <dt>Visualizações</dt>
                  <dd>{numero(a.visualizacoes)}</dd>
                </div>
                <div>
                  <dt>Cliques</dt>
                  <dd>{numero(a.cliques)}</dd>
                </div>
                <div>
                  <dt>Taxa</dt>
                  <dd>{taxaCliques(a.cliques, a.visualizacoes)}</dd>
                </div>
              </dl>
              <div className="an-item-acoes">
                <Link to={`/anuncios/${a.id}`} className="botao pequeno">
                  Editar
                </Link>
                <button type="button" className="botao pequeno" disabled={alternar.isPending || !a.anuncianteId} onClick={() => alternar.mutate(a)}>
                  {a.ativo ? 'Desligar' : 'Ligar'}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
