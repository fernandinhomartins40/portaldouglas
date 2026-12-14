import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router';
import { api } from '../../api';
import { camposDoErro, mensagem, useAnunciantes, useAnuncios, useRefs } from './dados';
import { ESPACOS, tamanhoNoPortal } from './logica';
import { corpoDoAnuncio } from './Lista';
import type { Anuncio, Posicao, Ref } from './tipos';

type Form = ReturnType<typeof corpoDoAnuncio>;
const VAZIO: Form = {
  anuncianteId: null,
  texto: '',
  imagemUrl: '',
  largura: 0,
  altura: 0,
  link: '',
  whatsapp: '',
  posicao: 'faixa',
  tipo: 'comercial',
  cidades: [],
  editorias: [],
  inicio: '',
  fim: '',
  ordem: 0,
  ativo: true,
};

/** Largura e altura reais da imagem escolhida. */
function medir(arquivo: File): Promise<{ largura: number; altura: number }> {
  return new Promise((ok, erro) => {
    const img = new Image();
    const url = URL.createObjectURL(arquivo);
    img.onload = () => {
      ok({ largura: img.naturalWidth, altura: img.naturalHeight });
      URL.revokeObjectURL(url);
    };
    img.onerror = () => erro(new Error('Não conseguimos abrir essa imagem. Use PNG, JPG, WebP ou GIF.'));
    img.src = url;
  });
}

export function FormAnuncio() {
  const { id } = useParams();
  const lista = useAnuncios();
  const existente = id ? lista.data?.itens.find((a) => a.id === Number(id)) : undefined;
  if (id && lista.isPending) return <p className="carregando">Carregando…</p>;
  if (id && !existente) return <p className="vazio">Anúncio não encontrado. <Link to="/anuncios">Voltar</Link></p>;
  return <Formulario key={id ?? 'novo'} anuncio={existente} />;
}

function Formulario({ anuncio }: { anuncio: Anuncio | undefined }) {
  const [f, setF] = useState<Form>(anuncio ? corpoDoAnuncio(anuncio) : VAZIO);
  const muda = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const anunciantes = useAnunciantes();
  const cidades = useRefs('cidades');
  const editorias = useRefs('editorias');
  const navegar = useNavigate();
  const qc = useQueryClient();
  const arquivo = useRef<HTMLInputElement>(null);

  const enviarArte = useMutation({
    mutationFn: async (a: File) => {
      const medida = await medir(a);
      const { url } = await api<{ url: string }>('/api/anuncios/arte', { method: 'POST', body: a, headers: { 'content-type': a.type } });
      return { ...medida, url };
    },
    onSuccess: (r) => setF((x) => ({ ...x, imagemUrl: r.url, largura: r.largura, altura: r.altura })),
  });

  const salvar = useMutation({
    mutationFn: () =>
      api<Anuncio>(anuncio ? `/api/anuncios/${anuncio.id}` : '/api/anuncios', { method: anuncio ? 'PUT' : 'POST', body: JSON.stringify(f) }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['anuncios'] });
      void navegar('/anuncios');
    },
  });
  const erros = camposDoErro(salvar.error);
  const marcar = (k: 'cidades' | 'editorias', slug: string, sim: boolean) =>
    muda(k, sim ? [...f[k], slug] : f[k].filter((s) => s !== slug));

  return (
    <form
      className="an-form"
      onSubmit={(e) => {
        e.preventDefault();
        salvar.mutate();
      }}
    >
      <div className="an-topo">
        <h1 className="hl">{anuncio ? 'Editar anúncio' : 'Novo anúncio'}</h1>
        <Link to="/anuncios" className="botao">
          Voltar
        </Link>
      </div>

      <fieldset className="card an-bloco">
        <legend>Quem anuncia</legend>
        <label className="campo">
          Anunciante
          <select className="fld" value={f.anuncianteId ?? ''} onChange={(e) => muda('anuncianteId', e.target.value ? Number(e.target.value) : null)}>
            <option value="">Escolha…</option>
            {anunciantes.data?.map((a) => (
              <option key={a.id} value={a.id}>
                {a.nome}
              </option>
            ))}
          </select>
          <span className="meta">
            Não está na lista? <Link to="/anuncios/anunciantes">Cadastre o anunciante</Link>.
          </span>
          {erros.anuncianteId && <span className="erro">{erros.anuncianteId}</span>}
        </label>
        <fieldset className="an-opcoes">
          <legend>Tipo</legend>
          <label>
            <input type="radio" checked={f.tipo === 'comercial'} onChange={() => muda('tipo', 'comercial')} /> Comercial
          </label>
          <label>
            <input type="radio" checked={f.tipo === 'institucional'} onChange={() => muda('tipo', 'institucional')} /> Institucional (prefeitura,
            órgão público ou político): sai do ar no período eleitoral
          </label>
        </fieldset>
      </fieldset>

      <fieldset className="card an-bloco">
        <legend>Arte</legend>
        <fieldset className="an-opcoes">
          <legend>Formato</legend>
          {(Object.keys(ESPACOS) as Posicao[]).map((p) => (
            <label key={p}>
              <input type="radio" checked={f.posicao === p} onChange={() => muda('posicao', p)} /> {ESPACOS[p].nome}, sugestão {ESPACOS[p].sugestao}
            </label>
          ))}
        </fieldset>
        <div className="linha-botoes">
          <button type="button" className="botao" onClick={() => arquivo.current?.click()} disabled={enviarArte.isPending}>
            {enviarArte.isPending ? 'Enviando…' : f.imagemUrl ? 'Trocar a arte' : 'Escolher a arte'}
          </button>
          {f.largura > 0 && (
            <span className="meta">
              {f.largura} × {f.altura} px
            </span>
          )}
        </div>
        <input
          ref={arquivo}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          hidden
          onChange={(e) => {
            const a = e.target.files?.[0];
            if (a) enviarArte.mutate(a);
            e.target.value = '';
          }}
        />
        {enviarArte.isError && <span className="erro">{mensagem(enviarArte.error)}</span>}
        {erros.imagemUrl && <span className="erro">{erros.imagemUrl}</span>}
        {f.imagemUrl && <Previa url={f.imagemUrl} largura={f.largura} altura={f.altura} posicao={f.posicao} />}
        <label className="campo">
          O que está escrito na arte
          <textarea className="fld" rows={2} value={f.texto} onChange={(e) => muda('texto', e.target.value)} />
          <span className="meta">Quem usa leitor de tela ouve este texto no lugar da imagem.</span>
          {erros.texto && <span className="erro">{erros.texto}</span>}
        </label>
      </fieldset>

      <fieldset className="card an-bloco">
        <legend>Para onde vai o clique</legend>
        <label className="campo">
          WhatsApp do anunciante
          <input className="fld" inputMode="tel" placeholder="(42) 99999-9999" value={f.whatsapp ?? ''} onChange={(e) => muda('whatsapp', e.target.value)} />
          <span className="meta">Com WhatsApp, o clique abre a conversa com a mensagem “Vi seu anúncio no Portal Douglas”.</span>
          {erros.whatsapp && <span className="erro">{erros.whatsapp}</span>}
        </label>
        <label className="campo">
          Ou um link
          <input className="fld" inputMode="url" placeholder="https://… ou tel:+5542…" value={f.link ?? ''} onChange={(e) => muda('link', e.target.value)} />
          {erros.link && <span className="erro">{erros.link}</span>}
        </label>
      </fieldset>

      <fieldset className="card an-bloco">
        <legend>Onde e quando aparece</legend>
        <Escolhas titulo="Cidades" opcoes={cidades} marcados={f.cidades} aoMarcar={(s, v) => marcar('cidades', s, v)} />
        <Escolhas titulo="Editorias" opcoes={editorias} marcados={f.editorias} aoMarcar={(s, v) => marcar('editorias', s, v)} />
        <div className="an-filtros">
          <label className="campo">
            Começa em
            <input className="fld" type="date" value={f.inicio ?? ''} onChange={(e) => muda('inicio', e.target.value)} />
          </label>
          <label className="campo">
            Termina em
            <input className="fld" type="date" value={f.fim ?? ''} min={f.inicio ?? undefined} onChange={(e) => muda('fim', e.target.value)} />
            {erros.fim && <span className="erro">{erros.fim}</span>}
          </label>
          <label className="campo">
            Ordem
            <input className="fld" type="number" value={f.ordem} onChange={(e) => muda('ordem', Number(e.target.value) || 0)} />
          </label>
        </div>
        <span className="meta">Sem datas, fica no ar até ser desligado. Ao marcar uma cobrança como paga, o período pago entra aqui sozinho.</span>
        <label className="an-check">
          <input type="checkbox" checked={f.ativo} onChange={(e) => muda('ativo', e.target.checked)} /> Ligado
        </label>
        {erros.ativo && <span className="erro">{erros.ativo}</span>}
      </fieldset>

      {salvar.isError && !Object.keys(erros).length && <p className="erro" role="alert">{mensagem(salvar.error)}</p>}
      {Object.keys(erros).length > 0 && <p className="erro" role="alert">Confira os campos marcados.</p>}
      <div className="linha-botoes">
        <button className="botao primario" disabled={salvar.isPending}>
          {salvar.isPending ? 'Salvando…' : 'Salvar anúncio'}
        </button>
      </div>
    </form>
  );
}

function Escolhas({ titulo, opcoes, marcados, aoMarcar }: { titulo: string; opcoes: Ref[]; marcados: string[]; aoMarcar: (slug: string, sim: boolean) => void }) {
  return (
    <fieldset className="an-opcoes an-grade">
      <legend>
        {titulo} <span className="meta">{marcados.length ? `${marcados.length} escolhidas` : 'nenhuma marcada = aparece em todas'}</span>
      </legend>
      {opcoes.map((o) => (
        <label key={o.slug}>
          <input type="checkbox" checked={marcados.includes(o.slug)} onChange={(e) => aoMarcar(o.slug, e.target.checked)} /> {o.nome}
        </label>
      ))}
    </fieldset>
  );
}

/** Como a arte aparece no portal, em escala real (o computador é reduzido para caber na tela do painel). */
function Previa({ url, largura, altura, posicao }: { url: string; largura: number; altura: number; posicao: Posicao }) {
  const e = ESPACOS[posicao];
  return (
    <div className="an-previa">
      {(['computador', 'celular'] as const).map((onde) => {
        const t = tamanhoNoPortal(largura, altura, e[onde]);
        return (
          <figure key={onde}>
            <figcaption>
              No {onde}: {t.largura} × {t.altura} px{t.reduzida ? ' (reduzida para caber)' : ''}
            </figcaption>
            <div className="an-previa-espaco" style={{ maxWidth: e[onde] + 24 }}>
              <span className="an-previa-rotulo">Publicidade</span>
              <img src={url} alt="" style={{ width: t.largura || undefined, maxWidth: '100%', height: 'auto' }} />
            </div>
          </figure>
        );
      })}
    </div>
  );
}
