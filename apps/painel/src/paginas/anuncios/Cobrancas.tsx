import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { api } from '../../api';
import { camposDoErro, mensagem, useAnuncios } from './dados';
import { centavosDe, dataBr, hoje, reais, somarDias } from './logica';
import type { Cobranca, ConfigPix, StatusCobranca } from './tipos';

const ROTULO: Record<StatusCobranca, string> = { pendente: 'Aguardando pagamento', paga: 'Paga', cancelada: 'Cancelada' };
const TOM: Record<StatusCobranca, string> = { pendente: 'aviso', paga: 'ok', cancelada: 'neutro' };

export function Cobrancas() {
  const lista = useQuery({ queryKey: ['anuncios', 'cobrancas'], queryFn: () => api<Cobranca[]>('/api/anuncios/cobrancas') });
  const pix = useQuery({ queryKey: ['anuncios', 'pix'], queryFn: () => api<ConfigPix>('/api/anuncios/pix') });
  const [aberta, setAberta] = useState<string | null>(null);
  const selecionada = lista.data?.find((c) => c.id === aberta);

  return (
    <>
      <div className="an-topo">
        <h1 className="hl">Cobranças</h1>
      </div>
      {pix.data && !pix.data.pix && (
        <p className="an-aviso">
          Antes de cobrar, cadastre a chave Pix em <Link to="/anuncios/configuracao">Pix e período eleitoral</Link>.
        </p>
      )}
      <NovaCobranca aoCriar={setAberta} asaas={!!pix.data?.asaas} />
      {selecionada && <DetalheCobranca c={selecionada} aoFechar={() => setAberta(null)} />}
      {lista.isPending && <p className="carregando">Carregando…</p>}
      {lista.data?.length === 0 && <p className="vazio">Nenhuma cobrança ainda.</p>}
      <ul className="an-lista">
        {lista.data?.map((c) => (
          <li key={c.id} className="an-item an-item-simples">
            <div className="an-item-texto">
              <strong className="an-item-nome">
                {c.anunciante?.nome ?? 'Sem anunciante'} · {reais(c.valorCentavos)}
              </strong>
              <span className="meta">
                {c.anuncio.posicao === 'faixa' ? 'Faixa' : 'Lateral'}, {dataBr(c.inicio)} a {dataBr(c.fim)}
              </span>
              <span className={`an-selo an-selo-${TOM[c.status]}`}>
                {ROTULO[c.status]}
                {c.pagaEm && ` em ${dataBr(c.pagaEm)}`}
              </span>
            </div>
            <button type="button" className="botao pequeno" onClick={() => setAberta(c.id)}>
              {c.status === 'pendente' ? 'Ver Pix' : 'Detalhes'}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function NovaCobranca({ aoCriar, asaas }: { aoCriar: (id: string) => void; asaas: boolean }) {
  const anuncios = useAnuncios();
  const [f, setF] = useState({ anuncioId: '', valor: '', inicio: hoje(), fim: somarDias(hoje(), 29), metodo: 'pix_manual' });
  const valorCentavos = centavosDe(f.valor);
  const qc = useQueryClient();
  const criar = useMutation({
    mutationFn: () =>
      api<Cobranca>('/api/anuncios/cobrancas', {
        method: 'POST',
        body: JSON.stringify({ anuncioId: Number(f.anuncioId), valorCentavos, inicio: f.inicio, fim: f.fim, metodo: f.metodo }),
      }),
    onSuccess: async (c) => {
      await qc.invalidateQueries({ queryKey: ['anuncios', 'cobrancas'] });
      aoCriar(c.id);
      setF((x) => ({ ...x, anuncioId: '', valor: '' }));
    },
  });
  const erros = camposDoErro(criar.error);
  return (
    <form
      className="card an-bloco"
      onSubmit={(e) => {
        e.preventDefault();
        criar.mutate();
      }}
    >
      <h2>Nova cobrança</h2>
      <div className="an-filtros">
        <label className="campo an-largo">
          Anúncio
          <select className="fld" value={f.anuncioId} onChange={(e) => setF({ ...f, anuncioId: e.target.value })} required>
            <option value="">Escolha…</option>
            {anuncios.data?.itens.map((a) => (
              <option key={a.id} value={a.id}>
                {a.anunciante}, {a.posicao === 'faixa' ? 'faixa' : 'lateral'}: {a.texto.slice(0, 50)}
              </option>
            ))}
          </select>
        </label>
        <label className="campo">
          Valor (R$)
          <input className="fld" inputMode="decimal" placeholder="150,00" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} required />
          {f.valor && valorCentavos === null && <span className="erro">Escreva só o valor, como 150 ou 150,00.</span>}
          {erros.valorCentavos && <span className="erro">{erros.valorCentavos}</span>}
        </label>
        <label className="campo">
          De
          <input className="fld" type="date" value={f.inicio} onChange={(e) => setF({ ...f, inicio: e.target.value })} required />
        </label>
        <label className="campo">
          Até
          <input className="fld" type="date" value={f.fim} min={f.inicio} onChange={(e) => setF({ ...f, fim: e.target.value })} required />
          {erros.fim && <span className="erro">{erros.fim}</span>}
        </label>
        {asaas && (
          <label className="campo">
            Como cobrar
            <select className="fld" value={f.metodo} onChange={(e) => setF({ ...f, metodo: e.target.value })}>
              <option value="pix_manual">Pix na minha chave</option>
              <option value="asaas">Pix pelo Asaas (confirma sozinho)</option>
            </select>
          </label>
        )}
      </div>
      {criar.isError && <p className="erro" role="alert">{mensagem(criar.error)}</p>}
      <div className="linha-botoes">
        <button className="botao primario" disabled={criar.isPending || valorCentavos === null}>
          {criar.isPending ? 'Gerando…' : 'Gerar Pix'}
        </button>
      </div>
    </form>
  );
}

function DetalheCobranca({ c, aoFechar }: { c: Cobranca; aoFechar: () => void }) {
  const [pagaEm, setPagaEm] = useState(hoje());
  const [observacao, setObservacao] = useState('');
  const [copiado, setCopiado] = useState(false);
  const qc = useQueryClient();
  const acao = useMutation({
    mutationFn: (qual: 'paga' | 'cancelar') =>
      api<Cobranca>(`/api/anuncios/cobrancas/${c.id}/${qual}`, { method: 'POST', body: JSON.stringify(qual === 'paga' ? { pagaEm, observacao } : {}) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['anuncios'] }),
  });
  const copiar = async () => {
    await navigator.clipboard.writeText(c.pixCopiaECola);
    setCopiado(true);
  };

  return (
    <section className="card an-bloco an-cobranca" aria-label="Cobrança">
      <div className="an-topo">
        <h2>
          {c.anunciante?.nome} · {reais(c.valorCentavos)}
        </h2>
        <button type="button" className="botao pequeno" onClick={aoFechar}>
          Fechar
        </button>
      </div>
      <p className="meta">
        Anúncio de {c.anuncio.posicao === 'faixa' ? 'faixa' : 'lateral'} de {dataBr(c.inicio)} a {dataBr(c.fim)}. Identificador {c.txid}.
      </p>
      <div className="an-pix">
        {c.pixCopiaECola && <img src={c.qrCode} alt="QR Code do Pix" width={220} height={220} />}
        <div className="an-pix-texto">
          <label className="campo">
            Pix copia e cola
            <textarea className="fld an-copia" readOnly rows={4} value={c.pixCopiaECola} onFocus={(e) => e.target.select()} />
          </label>
          <div className="linha-botoes">
            <button type="button" className="botao" onClick={() => void copiar()}>
              {copiado ? 'Copiado' : 'Copiar código'}
            </button>
            {c.whatsappUrl ? (
              <a className="botao an-whatsapp" href={c.whatsappUrl} target="_blank" rel="noopener">
                Mandar pelo WhatsApp
              </a>
            ) : (
              <span className="meta">Cadastre o WhatsApp do anunciante para mandar por lá.</span>
            )}
          </div>
        </div>
      </div>

      {c.status === 'pendente' ? (
        <div className="an-filtros">
          <label className="campo">
            Pago em
            <input className="fld" type="date" value={pagaEm} max={hoje()} onChange={(e) => setPagaEm(e.target.value)} />
          </label>
          <label className="campo an-largo">
            Observação
            <input className="fld" value={observacao} onChange={(e) => setObservacao(e.target.value)} placeholder="Ex.: Pix conferido no extrato" />
          </label>
          <button type="button" className="botao primario" disabled={acao.isPending} onClick={() => acao.mutate('paga')}>
            Marcar como paga
          </button>
          <button type="button" className="botao" disabled={acao.isPending} onClick={() => acao.mutate('cancelar')}>
            Cancelar cobrança
          </button>
        </div>
      ) : (
        <p className={`an-selo an-selo-${TOM[c.status]}`}>
          {ROTULO[c.status]}
          {c.pagaEm && ` em ${dataBr(c.pagaEm)}`}
          {c.observacao && `: ${c.observacao}`}
        </p>
      )}
      {c.status === 'paga' && <p className="meta">O anúncio fica no ar no período pago.</p>}
      {acao.isError && <p className="erro" role="alert">{mensagem(acao.error)}</p>}
    </section>
  );
}
