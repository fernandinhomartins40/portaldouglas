import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Navigate } from 'react-router';
import { api } from '../api';
import { CampoCidade, CampoFoto, Erro } from '../componentes/Campos';
import { EditorRico } from '../componentes/EditorRico';
import { Publicacao, useMateria, type Envio } from '../componentes/Publicacao';
import { useOpcoes } from '../opcoes';
import type { Materia, MontagemIa } from '../tipos';
import { iaIndisponivel, tagsDeTexto } from '../util';

export function Editor() {
  const m = useMateria('/api/redacao/materias', '/materias');
  if (m.id && m.carregada.isPending) return <p className="carregando">Carregando a matéria…</p>;
  if (m.carregada.error) return <p className="erro" role="alert">{m.carregada.error.message}</p>;
  const materia = m.carregada.data ?? null;
  if (materia?.falecimento) return <Navigate to={`/falecimentos/${materia.id}`} replace />;
  // A chave remonta o formulário com o que o servidor gravou (texto já sanitizado).
  return <Formulario key={materia ? `${materia.id}-${materia.atualizadaEm}` : 'nova'} materia={materia} m={m} />;
}

interface Form {
  titulo: string;
  resumo: string;
  corpoHtml: string;
  capaUrl: string | null;
  cidadeSlug: string | null;
  editoriaSlug: string;
  tags: string;
  plantao: boolean;
  patrocinada: boolean;
}

const doServidor = (x: Materia | null): Form => ({
  titulo: x?.titulo ?? '',
  resumo: x?.resumo ?? '',
  corpoHtml: x?.corpoHtml ?? '',
  capaUrl: x?.capaUrl ?? null,
  cidadeSlug: x ? x.cidadeSlug : 'palmital',
  editoriaSlug: x?.editoriaSlug ?? 'geral',
  tags: x?.tags.join(', ') ?? '',
  plantao: x?.plantao ?? false,
  patrocinada: x?.patrocinada ?? false,
});

function Formulario({ materia, m }: { materia: Materia | null; m: ReturnType<typeof useMateria> }) {
  const { editorias } = useOpcoes();
  const [f, setF] = useState<Form>(() => doServidor(materia));
  const [versaoCorpo, setVersaoCorpo] = useState(0);
  const [textoSolto, setTextoSolto] = useState('');
  const [avisosIa, setAvisosIa] = useState<string[]>([]);
  const mudar = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const c = m.campos;

  const ia = useMutation({
    mutationFn: () => api<MontagemIa>('/api/redacao/ia/montar', { method: 'POST', body: JSON.stringify({ texto: textoSolto }) }),
    onSuccess: (r) => {
      setF((x) => ({
        ...x,
        titulo: r.titulo,
        resumo: r.resumo,
        corpoHtml: r.corpoHtml,
        cidadeSlug: r.cidadeSlug ?? x.cidadeSlug,
        editoriaSlug: r.editoriaSlug || x.editoriaSlug,
        tags: r.tags.join(', '),
      }));
      setVersaoCorpo((v) => v + 1);
      setAvisosIa(r.avisos);
    },
  });

  const enviar = (e: Envio) => m.gravar.mutate({ ...f, tags: tagsDeTexto(f.tags), ...e });

  return (
    <>
      <div className="cabecalho-pagina">
        <h1 className="hl">{materia ? 'Editar matéria' : 'Nova matéria'}</h1>
        {materia?.origem === 'blogger' && <p className="meta">Veio do Blogger. Ao salvar aqui, a versão do portal passa a valer.</p>}
      </div>

      <div className="grade-editor">
        <section className="card pilha ia" aria-labelledby="titulo-ia">
          <h2 id="titulo-ia">Montar com IA</h2>
          <label className="campo">
            Escreva do seu jeito ou cole a mensagem que recebeu
            <textarea className="fld" rows={6} value={textoSolto} onChange={(e) => setTextoSolto(e.target.value)} placeholder="sábado à noite houve um acidente na PR-466..." />
          </label>
          <button className="botao primario" disabled={ia.isPending || textoSolto.trim().length < 20} onClick={() => ia.mutate()}>
            {ia.isPending ? 'Montando…' : 'Montar a matéria com IA'}
          </button>
          {ia.error && (
            <p className="erro" role="alert">
              {iaIndisponivel(ia.error) ? 'IA indisponível no momento. Escreva a matéria nos campos ao lado.' : ia.error.message}
            </p>
          )}
          {ia.isSuccess && <p className="aviso-ok">A IA preencheu os campos. Revise antes de publicar.</p>}
          {avisosIa.length > 0 && (
            <ul className="aviso-ia">
              {avisosIa.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          )}
          <p className="meta">Nada é publicado sem você revisar.</p>
        </section>

        <section className="card pilha texto" aria-label="Texto da matéria">
          <label className="campo">
            Título
            <input className="fld titulo" value={f.titulo} onChange={(e) => mudar('titulo', e.target.value)} maxLength={200} aria-invalid={!!c.titulo} />
            <Erro texto={c.titulo} />
          </label>
          <label className="campo">
            Resumo
            <textarea className="fld" rows={2} value={f.resumo} onChange={(e) => mudar('resumo', e.target.value)} maxLength={400} aria-invalid={!!c.resumo} />
            <Erro texto={c.resumo} />
          </label>
          <div className="campo">
            <span id="rotulo-corpo">Texto</span>
            <EditorRico key={versaoCorpo} inicial={f.corpoHtml} aoMudar={(h) => mudar('corpoHtml', h)} rotuloId="rotulo-corpo" />
            <Erro texto={c.corpoHtml} />
          </div>
        </section>

        <Publicacao
          materia={materia}
          pendente={m.pendente}
          aoEnviar={enviar}
          aoDespublicar={() => m.despublicar.mutate()}
          aviso={m.aviso}
          erro={m.erro}
        >
          <CampoFoto rotulo="Foto de capa" valor={f.capaUrl} aoMudar={(v) => mudar('capaUrl', v)} erro={c.capaUrl} />
          <CampoCidade valor={f.cidadeSlug} aoMudar={(v) => mudar('cidadeSlug', v)} erro={c.cidadeSlug} />
          <label className="campo">
            Editoria
            <select className="fld" value={f.editoriaSlug} onChange={(e) => mudar('editoriaSlug', e.target.value)}>
              {editorias.map((x) => (
                <option key={x.slug} value={x.slug}>{x.nome}</option>
              ))}
            </select>
            <Erro texto={c.editoriaSlug} />
          </label>
          <label className="campo">
            Tags
            <input className="fld" value={f.tags} onChange={(e) => mudar('tags', e.target.value)} placeholder="separadas por vírgula" />
          </label>
          <label className="marcar plantao">
            <input type="checkbox" checked={f.plantao} onChange={(e) => mudar('plantao', e.target.checked)} />
            <span>
              <b>Plantão</b> · faixa vermelha no topo do portal por 6 horas
            </span>
          </label>
          <label className="marcar publi">
            <input type="checkbox" checked={f.patrocinada} onChange={(e) => mudar('patrocinada', e.target.checked)} />
            <span>
              <b>Patrocinada</b> · sai marcada como publicidade
            </span>
          </label>
        </Publicacao>
      </div>
    </>
  );
}
