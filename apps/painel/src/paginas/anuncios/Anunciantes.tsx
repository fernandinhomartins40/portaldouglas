import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../api';
import { camposDoErro, mensagem, useAnunciantes } from './dados';
import { whatsappParaExibir } from './logica';
import type { Anunciante } from './tipos';

const VAZIO = { nome: '', contato: '', whatsapp: '', documento: '' };

export function Anunciantes() {
  const lista = useAnunciantes();
  const [editando, setEditando] = useState<Anunciante | null>(null);
  const [f, setF] = useState(VAZIO);
  const qc = useQueryClient();
  const salvar = useMutation({
    mutationFn: () =>
      api<Anunciante>(editando ? `/api/anuncios/anunciantes/${editando.id}` : '/api/anuncios/anunciantes', {
        method: editando ? 'PUT' : 'POST',
        body: JSON.stringify(f),
      }),
    onSuccess: async () => {
      setF(VAZIO);
      setEditando(null);
      await qc.invalidateQueries({ queryKey: ['anuncios'] });
    },
  });
  const erros = camposDoErro(salvar.error);
  const editar = (a: Anunciante) => {
    setEditando(a);
    setF({ nome: a.nome, contato: a.contato, whatsapp: whatsappParaExibir(a.whatsapp), documento: a.documento ?? '' });
    salvar.reset();
  };

  return (
    <>
      <div className="an-topo">
        <h1 className="hl">Anunciantes</h1>
      </div>
      <form
        className="card an-bloco an-form-curto"
        onSubmit={(e) => {
          e.preventDefault();
          salvar.mutate();
        }}
      >
        <h2>{editando ? `Editar ${editando.nome}` : 'Novo anunciante'}</h2>
        <label className="campo">
          Nome (como aparece no portal)
          <input className="fld" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} required />
          {erros.nome && <span className="erro">{erros.nome}</span>}
        </label>
        <label className="campo">
          Contato (pessoa, e-mail)
          <input className="fld" value={f.contato} onChange={(e) => setF({ ...f, contato: e.target.value })} />
        </label>
        <label className="campo">
          WhatsApp
          <input className="fld" inputMode="tel" placeholder="(42) 99999-9999" value={f.whatsapp} onChange={(e) => setF({ ...f, whatsapp: e.target.value })} />
          <span className="meta">Para mandar a cobrança pelo WhatsApp.</span>
          {erros.whatsapp && <span className="erro">{erros.whatsapp}</span>}
        </label>
        <label className="campo">
          CPF ou CNPJ (opcional)
          <input className="fld" inputMode="numeric" value={f.documento} onChange={(e) => setF({ ...f, documento: e.target.value })} />
          {erros.documento && <span className="erro">{erros.documento}</span>}
        </label>
        {salvar.isError && <p className="erro" role="alert">{mensagem(salvar.error)}</p>}
        <div className="linha-botoes">
          <button className="botao primario" disabled={salvar.isPending}>
            {editando ? 'Salvar' : 'Cadastrar'}
          </button>
          {editando && (
            <button type="button" className="botao" onClick={() => (setEditando(null), setF(VAZIO))}>
              Cancelar
            </button>
          )}
        </div>
      </form>

      {lista.isPending && <p className="carregando">Carregando…</p>}
      <ul className="an-lista">
        {lista.data?.map((a) => (
          <li key={a.id} className="an-item an-item-simples">
            <div className="an-item-texto">
              <strong className="an-item-nome">{a.nome}</strong>
              <span className="meta">
                {[a.contato, whatsappParaExibir(a.whatsapp), `${a.anuncios} ${a.anuncios === 1 ? 'anúncio' : 'anúncios'}`].filter(Boolean).join(' · ')}
              </span>
            </div>
            <div className="an-item-acoes">
              <button type="button" className="botao pequeno" onClick={() => editar(a)}>
                Editar
              </button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
