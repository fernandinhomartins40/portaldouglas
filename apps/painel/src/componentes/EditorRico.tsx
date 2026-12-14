/** Corpo da matéria: negrito, itálico, intertítulo, listas, citação, link, foto e vídeo do YouTube (TipTap). */
import { useRef, useState, type ReactNode } from 'react';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import Youtube from '@tiptap/extension-youtube';
import { enviarImagem } from '../midia';
import { embrulharYoutube } from '../util';

function B({ ligado, rotulo, acao, children }: { ligado?: boolean; rotulo: string; acao: () => void; children: ReactNode }) {
  return (
    // onMouseDown sem foco: o clique não tira a seleção do texto.
    <button type="button" className="ferramenta" aria-pressed={ligado} aria-label={rotulo} title={rotulo} onMouseDown={(e) => e.preventDefault()} onClick={acao}>
      {children}
    </button>
  );
}

export function EditorRico({ inicial, aoMudar, rotuloId }: { inicial: string; aoMudar: (html: string) => void; rotuloId: string }) {
  const arquivo = useRef<HTMLInputElement>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        link: { openOnClick: false, autolink: true, defaultProtocol: 'https' },
        underline: false,
      }),
      Image,
      Youtube.configure({ width: 640, height: 360, nocookie: true }),
    ],
    content: embrulharYoutube(inicial),
    editorProps: { attributes: { class: 'corpo-materia', 'aria-labelledby': rotuloId, 'aria-multiline': 'true', role: 'textbox' } },
    onUpdate: ({ editor: e }) => aoMudar(e.getHTML()),
  });
  const ativo = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      negrito: e?.isActive('bold') ?? false,
      italico: e?.isActive('italic') ?? false,
      h2: e?.isActive('heading', { level: 2 }) ?? false,
      h3: e?.isActive('heading', { level: 3 }) ?? false,
      lista: e?.isActive('bulletList') ?? false,
      numerada: e?.isActive('orderedList') ?? false,
      citacao: e?.isActive('blockquote') ?? false,
      link: e?.isActive('link') ?? false,
    }),
  });
  if (!editor || !ativo) return null;
  const c = () => editor.chain().focus();

  const link = () => {
    const atual = editor.getAttributes('link').href as string | undefined;
    const url = window.prompt('Endereço do link (deixe vazio para tirar o link)', atual ?? 'https://');
    if (url === null) return;
    if (!url.trim() || url.trim() === 'https://') c().extendMarkRange('link').unsetLink().run();
    else c().extendMarkRange('link').setLink({ href: /^(https?:|mailto:|tel:)/.test(url.trim()) ? url.trim() : `https://${url.trim()}` }).run();
  };
  const video = () => {
    const url = window.prompt('Cole o link do vídeo do YouTube');
    if (url && !c().setYoutubeVideo({ src: url.trim() }).run()) setErro('Não reconhecemos esse link do YouTube.');
  };
  const foto = async (f: File | undefined) => {
    if (!f) return;
    setErro('');
    setEnviando(true);
    try {
      c().setImage({ src: await enviarImagem(f), alt: '' }).run();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setEnviando(false);
      if (arquivo.current) arquivo.current.value = '';
    }
  };

  return (
    <div className="editor-rico">
      <div className="ferramentas" role="toolbar" aria-label="Formatação do texto">
        <B ligado={ativo.negrito} rotulo="Negrito" acao={() => c().toggleBold().run()}>
          <b>N</b>
        </B>
        <B ligado={ativo.italico} rotulo="Itálico" acao={() => c().toggleItalic().run()}>
          <i>I</i>
        </B>
        <span className="separador" />
        <B ligado={ativo.h2} rotulo="Intertítulo" acao={() => c().toggleHeading({ level: 2 }).run()}>
          Intertítulo
        </B>
        <B ligado={ativo.h3} rotulo="Intertítulo menor" acao={() => c().toggleHeading({ level: 3 }).run()}>
          T3
        </B>
        <B ligado={ativo.lista} rotulo="Lista" acao={() => c().toggleBulletList().run()}>
          • Lista
        </B>
        <B ligado={ativo.numerada} rotulo="Lista numerada" acao={() => c().toggleOrderedList().run()}>
          1. Lista
        </B>
        <B ligado={ativo.citacao} rotulo="Citação" acao={() => c().toggleBlockquote().run()}>
          “ ”
        </B>
        <span className="separador" />
        <B ligado={ativo.link} rotulo="Link" acao={link}>
          Link
        </B>
        <B rotulo="Foto" acao={() => arquivo.current?.click()}>
          {enviando ? 'Enviando…' : 'Foto'}
        </B>
        <B rotulo="Vídeo do YouTube" acao={video}>
          YouTube
        </B>
        <span className="separador" />
        <B rotulo="Desfazer" acao={() => c().undo().run()}>
          ↶
        </B>
        <B rotulo="Refazer" acao={() => c().redo().run()}>
          ↷
        </B>
        <input ref={arquivo} type="file" accept="image/*" hidden onChange={(e) => void foto(e.target.files?.[0])} />
      </div>
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
      <EditorContent editor={editor} />
    </div>
  );
}
