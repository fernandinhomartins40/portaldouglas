import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../api';
import { camposDoErro, mensagem } from './dados';
import { dataBr, hoje } from './logica';
import type { ConfigPix, PeriodoEleitoral } from './tipos';

const TIPOS_CHAVE: Record<string, string> = { cpf: 'CPF', cnpj: 'CNPJ', email: 'e-mail', telefone: 'celular', aleatoria: 'chave aleatória' };

export function Configuracao() {
  return (
    <>
      <div className="an-topo">
        <h1 className="hl">Pix e período eleitoral</h1>
      </div>
      <ConfigurarPix />
      <PeriodosEleitorais />
    </>
  );
}

function ConfigurarPix() {
  const atual = useQuery({ queryKey: ['anuncios', 'pix'], queryFn: () => api<ConfigPix>('/api/anuncios/pix') });
  if (atual.isPending) return <p className="carregando">Carregando…</p>;
  return <FormPix key={atual.data?.pix?.chave ?? 'vazio'} atual={atual.data ?? null} />;
}

function FormPix({ atual }: { atual: ConfigPix | null }) {
  const [f, setF] = useState({ chave: atual?.pix?.chave ?? '', nome: atual?.pix?.nome ?? '', cidade: atual?.pix?.cidade ?? 'Palmital' });
  const qc = useQueryClient();
  const salvar = useMutation({
    mutationFn: () => api<ConfigPix>('/api/anuncios/pix', { method: 'PUT', body: JSON.stringify(f) }),
    onSuccess: (r) => qc.setQueryData(['anuncios', 'pix'], r),
  });
  const erros = camposDoErro(salvar.error);
  return (
    <form
      className="card an-bloco an-form-curto"
      onSubmit={(e) => {
        e.preventDefault();
        salvar.mutate();
      }}
    >
      <h2>Para onde vai o Pix</h2>
      <p className="meta">Esses dados vão no QR Code de cada cobrança. O dinheiro cai direto nesta chave.</p>
      <label className="campo">
        Chave Pix
        <input className="fld" value={f.chave} onChange={(e) => setF({ ...f, chave: e.target.value })} placeholder="CPF, CNPJ, e-mail, celular ou chave aleatória" />
        {atual?.pix?.tipo && !salvar.isPending && <span className="meta">Chave cadastrada: {TIPOS_CHAVE[atual.pix.tipo] ?? atual.pix.tipo}</span>}
        {erros.chave && <span className="erro">{erros.chave}</span>}
      </label>
      <label className="campo">
        Nome de quem recebe
        <input className="fld" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} maxLength={100} />
        <span className="meta">Aparece no aplicativo do banco de quem paga (até 25 letras, sem acento).</span>
        {erros.nome && <span className="erro">{erros.nome}</span>}
      </label>
      <label className="campo">
        Cidade
        <input className="fld" value={f.cidade} onChange={(e) => setF({ ...f, cidade: e.target.value })} maxLength={60} />
        {erros.cidade && <span className="erro">{erros.cidade}</span>}
      </label>
      {salvar.isError && !erros.chave && <p className="erro">{mensagem(salvar.error)}</p>}
      {salvar.isSuccess && <p className="an-ok" role="status">Dados do Pix salvos.</p>}
      <div className="linha-botoes">
        <button className="botao primario" disabled={salvar.isPending}>
          Salvar
        </button>
      </div>
      {atual?.asaas && <p className="meta">Cobrança pelo Asaas também está ligada neste servidor.</p>}
    </form>
  );
}

function PeriodosEleitorais() {
  const lista = useQuery({ queryKey: ['anuncios', 'periodos'], queryFn: () => api<PeriodoEleitoral[]>('/api/anuncios/periodos-eleitorais') });
  const [f, setF] = useState({ nome: '', inicio: '', fim: '' });
  const qc = useQueryClient();
  const atualizar = () => qc.invalidateQueries({ queryKey: ['anuncios'] });
  const criar = useMutation({
    mutationFn: () => api('/api/anuncios/periodos-eleitorais', { method: 'POST', body: JSON.stringify(f) }),
    onSuccess: async () => {
      setF({ nome: '', inicio: '', fim: '' });
      await atualizar();
    },
  });
  const apagar = useMutation({
    mutationFn: (id: number) => api(`/api/anuncios/periodos-eleitorais/${id}`, { method: 'DELETE' }),
    onSuccess: atualizar,
  });
  const dia = hoje();
  return (
    <section className="card an-bloco an-form-curto">
      <h2>Período eleitoral</h2>
      <p className="meta">
        Entre as datas, publicidade institucional (prefeituras, órgãos públicos e políticos) sai do ar sozinha e não pode ser ligada. Volta
        depois do fim, se ainda estiver ligada e no período.
      </p>
      <ul className="an-lista">
        {lista.data?.map((p) => (
          <li key={p.id} className="an-item an-item-simples">
            <div className="an-item-texto">
              <strong>{p.nome}</strong>
              <span className="meta">
                {dataBr(p.inicio)} a {dataBr(p.fim)}
                {p.inicio <= dia && dia <= p.fim && ' · em andamento'}
              </span>
            </div>
            <button type="button" className="botao pequeno" onClick={() => apagar.mutate(p.id)} disabled={apagar.isPending}>
              Remover
            </button>
          </li>
        ))}
      </ul>
      <form
        className="an-filtros"
        onSubmit={(e) => {
          e.preventDefault();
          criar.mutate();
        }}
      >
        <label className="campo">
          Nome
          <input className="fld" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} placeholder="Eleições 2028" required />
        </label>
        <label className="campo">
          Início
          <input className="fld" type="date" value={f.inicio} onChange={(e) => setF({ ...f, inicio: e.target.value })} required />
        </label>
        <label className="campo">
          Fim
          <input className="fld" type="date" value={f.fim} min={f.inicio} onChange={(e) => setF({ ...f, fim: e.target.value })} required />
        </label>
        <button className="botao primario" disabled={criar.isPending}>
          Adicionar
        </button>
      </form>
      {criar.isError && <p className="erro">{mensagem(criar.error)}</p>}
    </section>
  );
}
