/** Cartão "Publicar" (matéria e falecimento): rascunho, publicar agora, agendar e despublicar. */
import { useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate, useParams } from 'react-router';
import { api, type ErroApi } from '../api';
import type { Acao, Materia } from '../tipos';
import { deCampoData, formatarData, paraCampoData, ROTULO_STATUS } from '../util';

export interface Envio {
  acao: Acao;
  publicarEm: string | null;
}

const AVISO: Record<Acao, string> = {
  rascunho: 'Rascunho salvo. Ainda não aparece no portal.',
  publicar: 'Pronto: a matéria está no portal.',
  agendar: 'Matéria agendada.',
};

/** Carrega (pelo :id da rota) e grava em `base` (/api/redacao/materias ou /falecimentos). */
export function useMateria(base: string, rota: string) {
  const { id } = useParams();
  const qc = useQueryClient();
  const navegar = useNavigate();
  const local = useLocation();
  const [aviso, setAviso] = useState<string>((local.state as { aviso?: string } | null)?.aviso ?? '');
  const carregada = useQuery({
    queryKey: ['materia', id],
    queryFn: () => api<Materia>(`/api/redacao/materias/${id}`),
    enabled: !!id,
  });
  const aoGravar = (m: Materia, texto: string) => {
    qc.setQueryData(['materia', m.id], m);
    void qc.invalidateQueries({ queryKey: ['materias'] });
    setAviso(texto);
    if (!id) navegar(`${rota}/${m.id}`, { replace: true, state: { aviso: texto } });
  };
  const gravar = useMutation({
    mutationFn: (corpo: Record<string, unknown> & Envio) => api<Materia>(id ? `${base}/${id}` : base, { method: id ? 'PUT' : 'POST', body: JSON.stringify(corpo) }),
    onMutate: () => setAviso(''),
    onSuccess: (m, corpo) => aoGravar(m, corpo.acao === 'agendar' ? `Matéria agendada para ${formatarData(m.publicadaEm)}.` : AVISO[corpo.acao]),
  });
  const despublicar = useMutation({
    mutationFn: () => api<Materia>(`/api/redacao/materias/${id}/despublicar`, { method: 'POST' }),
    onMutate: () => setAviso(''),
    onSuccess: (m) => aoGravar(m, 'A matéria saiu do portal e voltou a ser rascunho. O endereço continua reservado para ela.'),
  });
  const erro = (gravar.error ?? despublicar.error) as ErroApi | null;
  return { id, carregada, gravar, despublicar, aviso, erro, campos: erro?.campos ?? {}, pendente: gravar.isPending || despublicar.isPending };
}

export function Publicacao({
  materia,
  pendente,
  aoEnviar,
  aoDespublicar,
  aviso,
  erro,
  children,
}: {
  materia: Materia | null;
  pendente: boolean;
  aoEnviar: (e: Envio) => void;
  aoDespublicar: () => void;
  aviso: string;
  erro: ErroApi | null;
  children?: ReactNode;
}) {
  const status = materia?.status ?? 'rascunho';
  const [agendando, setAgendando] = useState(false);
  const [quando, setQuando] = useState(paraCampoData(status === 'agendada' ? materia!.publicadaEm : null));
  const noPortal = status === 'publicada';

  return (
    <aside className="card pilha publicacao" aria-labelledby="titulo-publicar">
      <div className="linha-titulo">
        <h2 id="titulo-publicar">Publicação</h2>
        <span className={`selo ${status}`}>{materia ? ROTULO_STATUS[status] : 'Nova'}</span>
      </div>
      {status === 'agendada' && <p className="meta">Sai no portal em {formatarData(materia!.publicadaEm)}.</p>}
      {noPortal && (
        <p className="meta">
          No portal desde {formatarData(materia!.publicadaEm)}.{' '}
          <a href={materia!.url} target="_blank" rel="noopener">
            Ver a matéria ↗
          </a>
        </p>
      )}
      {children}

      {aviso && (
        <p className="aviso-ok" role="status">
          {aviso}{' '}
          {noPortal && (
            <a href={materia!.url} target="_blank" rel="noopener">
              Abrir no portal ↗
            </a>
          )}
        </p>
      )}
      {erro && (
        <p className="erro" role="alert">
          {erro.message}
          {Object.keys(erro.campos).length > 0 && ' Veja os campos marcados.'}
        </p>
      )}

      {agendando ? (
        <div className="pilha agendar">
          <label className="campo">
            Publicar em
            <input className="fld" type="datetime-local" value={quando} onChange={(e) => setQuando(e.target.value)} />
          </label>
          <button className="botao primario grande" disabled={pendente || !quando} onClick={() => aoEnviar({ acao: 'agendar', publicarEm: deCampoData(quando) })}>
            Confirmar agendamento
          </button>
          <button className="botao" type="button" onClick={() => setAgendando(false)}>
            Voltar
          </button>
        </div>
      ) : (
        <div className="pilha">
          <button className="botao primario grande" disabled={pendente} onClick={() => aoEnviar({ acao: 'publicar', publicarEm: null })}>
            {pendente ? 'Salvando…' : noPortal ? 'Salvar alterações' : 'Publicar agora'}
          </button>
          {status === 'agendada' && (
            <button className="botao" disabled={pendente} onClick={() => aoEnviar({ acao: 'agendar', publicarEm: materia!.publicadaEm })}>
              Salvar e manter o agendamento
            </button>
          )}
          {!noPortal && (
            <button className="botao" disabled={pendente} onClick={() => setAgendando(true)}>
              {status === 'agendada' ? 'Mudar o horário' : 'Agendar'}
            </button>
          )}
          {!noPortal && status !== 'agendada' && (
            <button className="botao" disabled={pendente} onClick={() => aoEnviar({ acao: 'rascunho', publicarEm: null })}>
              Salvar rascunho
            </button>
          )}
          {(noPortal || status === 'agendada') && (
            <button
              className="botao perigo"
              disabled={pendente}
              onClick={() => {
                if (window.confirm(noPortal ? 'Tirar esta matéria do portal?' : 'Cancelar o agendamento?')) aoDespublicar();
              }}
            >
              {noPortal ? 'Despublicar' : 'Cancelar agendamento'}
            </button>
          )}
        </div>
      )}
    </aside>
  );
}
