'use client';
import { useEffect, useRef, useState } from 'react';

/**
 * "Ouvir a matéria": toca o áudio gerado pela IA em /midia/audio/<id>.mp3.
 * Só aparece se o arquivo existir (o nginx serve /midia/ direto do disco).
 */
export function OuvirMateria({ id, duracao }: { id: string; duracao: string }) {
  const src = `/midia/audio/${id}.mp3`;
  const [existe, setExiste] = useState(false);
  const [tocando, setTocando] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    const parar = new AbortController();
    fetch(src, { method: 'HEAD', signal: parar.signal })
      .then((r) => setExiste(r.ok && (r.headers.get('content-type') ?? '').startsWith('audio/')))
      .catch(() => {});
    return () => parar.abort();
  }, [src]);

  if (!existe) return null;
  const alternar = () => {
    const a = audio.current;
    if (!a) return;
    if (a.paused) void a.play().catch(() => setTocando(false));
    else a.pause();
  };
  return (
    <>
      <button type="button" className="botao contorno ouvir" onClick={alternar} aria-pressed={tocando}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          {tocando ? <path d="M6 4h4v16H6zM14 4h4v16h-4z" /> : <path d="M7 4l13 8-13 8z" />}
        </svg>
        {tocando ? 'Pausar a leitura' : `Ouvir a matéria · ${duracao}`}
      </button>
      <audio
        ref={audio}
        src={src}
        preload="none"
        onPlay={() => setTocando(true)}
        onPause={() => setTocando(false)}
        onEnded={() => setTocando(false)}
      />
    </>
  );
}
