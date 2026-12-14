import { useState } from 'react';
import { CampoCidade, CampoFoto, Erro } from '../componentes/Campos';
import { Publicacao, useMateria, type Envio } from '../componentes/Publicacao';
import type { Falecimento, Materia } from '../tipos';
import { deCampoData, paraCampoData } from '../util';

export function FormFalecimento() {
  const m = useMateria('/api/redacao/falecimentos', '/falecimentos');
  if (m.id && m.carregada.isPending) return <p className="carregando">Carregando…</p>;
  if (m.carregada.error) return <p className="erro" role="alert">{m.carregada.error.message}</p>;
  const materia = m.carregada.data ?? null;
  return <Formulario key={materia ? `${materia.id}-${materia.atualizadaEm}` : 'novo'} materia={materia} m={m} />;
}

/** Datas no formato do campo datetime-local enquanto se edita. */
type Form = Omit<Falecimento, 'idade'> & { idade: string };

const doServidor = (f: Falecimento | null | undefined): Form => ({
  nome: f?.nome ?? '',
  idade: f?.idade != null ? String(f.idade) : '',
  cidadeSlug: f ? f.cidadeSlug : 'palmital',
  velorioEm: paraCampoData(f?.velorioEm ?? null),
  velorioLocal: f?.velorioLocal ?? '',
  sepultamentoEm: paraCampoData(f?.sepultamentoEm ?? null),
  sepultamentoLocal: f?.sepultamentoLocal ?? '',
  fotoUrl: f?.fotoUrl ?? null,
});

function Formulario({ materia, m }: { materia: Materia | null; m: ReturnType<typeof useMateria> }) {
  const [f, setF] = useState<Form>(() => doServidor(materia?.falecimento));
  const mudar = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const c = (k: string) => m.campos[`falecimento.${k}`];

  const enviar = (e: Envio) =>
    m.gravar.mutate({
      falecimento: {
        ...f,
        idade: f.idade ? Number(f.idade) : null,
        velorioEm: deCampoData(f.velorioEm ?? ''),
        sepultamentoEm: deCampoData(f.sepultamentoEm ?? ''),
      },
      ...e,
    });

  return (
    <>
      <div className="cabecalho-pagina">
        <h1 className="hl">{materia ? 'Nota de falecimento' : 'Nova nota de falecimento'}</h1>
        <p className="meta">Preencha os dados: o texto da nota sai pronto, na editoria Falecimentos.</p>
      </div>
      <div className="grade-falecimento">
        <section className="card pilha" aria-label="Dados do falecimento">
          <div className="duas-colunas">
            <label className="campo largo">
              Nome completo
              <input className="fld titulo" value={f.nome} onChange={(e) => mudar('nome', e.target.value)} aria-invalid={!!c('nome')} />
              <Erro texto={c('nome')} />
            </label>
            <label className="campo">
              Idade
              <input className="fld" type="number" inputMode="numeric" min={0} max={130} value={f.idade} onChange={(e) => mudar('idade', e.target.value)} />
              <Erro texto={c('idade')} />
            </label>
            <CampoCidade valor={f.cidadeSlug} aoMudar={(v) => mudar('cidadeSlug', v)} erro={c('cidadeSlug')} />
          </div>
          <fieldset className="grupo">
            <legend>Velório</legend>
            <label className="campo">
              Local
              <input className="fld" value={f.velorioLocal ?? ''} onChange={(e) => mudar('velorioLocal', e.target.value)} placeholder="Ex.: Capela Mortuária Municipal" />
            </label>
            <label className="campo">
              Data e hora
              <input className="fld" type="datetime-local" value={f.velorioEm ?? ''} onChange={(e) => mudar('velorioEm', e.target.value)} />
              <Erro texto={c('velorioEm')} />
            </label>
          </fieldset>
          <fieldset className="grupo">
            <legend>Sepultamento</legend>
            <label className="campo">
              Local
              <input className="fld" value={f.sepultamentoLocal ?? ''} onChange={(e) => mudar('sepultamentoLocal', e.target.value)} placeholder="Ex.: Cemitério Municipal" />
            </label>
            <label className="campo">
              Data e hora
              <input className="fld" type="datetime-local" value={f.sepultamentoEm ?? ''} onChange={(e) => mudar('sepultamentoEm', e.target.value)} />
              <Erro texto={c('sepultamentoEm')} />
            </label>
          </fieldset>
          {materia && (
            <div className="previa">
              <span className="meta">Como está no portal</span>
              <h2 className="hl">{materia.titulo}</h2>
              <div className="corpo-materia" dangerouslySetInnerHTML={{ __html: materia.corpoHtml }} />
            </div>
          )}
        </section>
        <Publicacao materia={materia} pendente={m.pendente} aoEnviar={enviar} aoDespublicar={() => m.despublicar.mutate()} aviso={m.aviso} erro={m.erro}>
          <CampoFoto rotulo="Foto" valor={f.fotoUrl} aoMudar={(v) => mudar('fotoUrl', v)} erro={c('fotoUrl')} />
        </Publicacao>
      </div>
    </>
  );
}
