'use client';
import { useEffect, useRef, useState } from 'react';

/** Foto de destaque com o play em cima; ao clicar, o vídeo toca no mesmo lugar e tamanho. */
export function CapaVideo({ video, chamada, children }: { video: string; chamada: string; children: React.ReactNode }) {
  const [tocando, setTocando] = useState(false);
  const player = useRef<HTMLIFrameElement>(null);
  // O player do Blogger ignora autoplay: ele já fica carregado embaixo da foto e o clique passa direto para ele.
  const porBaixo = new URL(video).hostname.endsWith('blogger.com');

  useEffect(() => {
    if (!porBaixo) return;
    // Clique (ou Tab) dentro do iframe só aparece aqui fora como perda de foco da janela.
    const aoSair = () => document.activeElement === player.current && setTocando(true);
    window.addEventListener('blur', aoSair);
    return () => window.removeEventListener('blur', aoSair);
  }, [porBaixo]);
  useEffect(() => {
    // O botão clicado some: leva o foco do teclado para o player.
    if (tocando && !porBaixo) player.current?.focus();
  }, [tocando, porBaixo]);

  const iframe = (
    <iframe
      ref={player}
      className="capa capa-player"
      src={video}
      title={chamada}
      allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
      allowFullScreen
      referrerPolicy="strict-origin-when-cross-origin"
    />
  );
  const foto = (
    <>
      {children}
      <span className="capa-play" aria-hidden="true">
        <svg width="40" height="40" viewBox="0 0 24 24" fill="currentColor">
          <path d="M7 4l13 8-13 8z" />
        </svg>
      </span>
      <span className="capa-chamada">{chamada}</span>
    </>
  );

  if (porBaixo)
    return (
      <div className="capa-video">
        {iframe}
        {!tocando && (
          <div className="capa-por-cima" aria-hidden="true">
            {foto}
          </div>
        )}
      </div>
    );
  return tocando ? (
    iframe
  ) : (
    <button type="button" className="capa-video" onClick={() => setTocando(true)}>
      {foto}
    </button>
  );
}
