import { useId, useRef, useState } from 'react';
import { enviarImagem } from '../midia';
import { useOpcoes } from '../opcoes';

/** Foto com prévia: escolher (no celular abre a câmera ou a galeria), trocar e tirar. */
export function CampoFoto({ rotulo, valor, aoMudar, erro }: { rotulo: string; valor: string | null; aoMudar: (url: string | null) => void; erro?: string }) {
  const entrada = useRef<HTMLInputElement>(null);
  const [enviando, setEnviando] = useState(false);
  const [falha, setFalha] = useState('');
  const id = useId();
  const escolher = async (f: File | undefined) => {
    if (!f) return;
    setFalha('');
    setEnviando(true);
    try {
      aoMudar(await enviarImagem(f));
    } catch (e) {
      setFalha((e as Error).message);
    } finally {
      setEnviando(false);
      if (entrada.current) entrada.current.value = '';
    }
  };
  return (
    <div className="campo">
      <span id={id}>{rotulo}</span>
      {valor ? (
        <span className="foto">
          <img src={valor} alt="" />
          <span className="linha-botoes">
            <button type="button" className="botao pequeno" onClick={() => entrada.current?.click()} disabled={enviando}>
              {enviando ? 'Enviando…' : 'Trocar foto'}
            </button>
            <button type="button" className="botao pequeno" onClick={() => aoMudar(null)}>
              Tirar foto
            </button>
          </span>
        </span>
      ) : (
        <button type="button" className="foto-vazia" aria-describedby={id} onClick={() => entrada.current?.click()} disabled={enviando}>
          {enviando ? 'Enviando a foto…' : 'Escolher foto'}
        </button>
      )}
      <input ref={entrada} type="file" accept="image/*" hidden onChange={(e) => void escolher(e.target.files?.[0])} />
      {(falha || erro) && <span className="erro">{falha || erro}</span>}
    </div>
  );
}

export function CampoCidade({ valor, aoMudar, erro }: { valor: string | null; aoMudar: (v: string | null) => void; erro?: string }) {
  const { cidades } = useOpcoes();
  return (
    <label className="campo">
      Cidade
      <select className="fld" value={valor ?? ''} onChange={(e) => aoMudar(e.target.value || null)}>
        <option value="">Sem cidade (região)</option>
        {cidades.map((c) => (
          <option key={c.slug} value={c.slug}>{c.nome}</option>
        ))}
      </select>
      {erro && <span className="erro">{erro}</span>}
    </label>
  );
}

export const Erro = ({ texto }: { texto?: string | undefined }) => (texto ? <span className="erro">{texto}</span> : null);
