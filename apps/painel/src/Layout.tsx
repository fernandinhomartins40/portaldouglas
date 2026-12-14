import { Suspense, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { temPermissao } from '@pd/shared';
import { useSair, useSessao } from './Sessao';

export function Layout() {
  const { data } = useSessao();
  const sair = useSair();
  const [aberto, setAberto] = useState(false);
  const local = useLocation();
  const [rotaVista, setRotaVista] = useState(local.key);
  // Fecha o menu do celular ao trocar de página.
  if (rotaVista !== local.key) {
    setRotaVista(local.key);
    setAberto(false);
  }
  const usuario = data!.usuario;
  const redacao = temPermissao(usuario.papel, 'materias:editar');
  const anuncios = temPermissao(usuario.papel, 'anuncios:gerir') || temPermissao(usuario.papel, 'anuncios:proprios');

  return (
    <div className="painel">
      <header className="menu" data-aberto={aberto}>
        <div className="menu-topo">
          <Link to="/materias" className="menu-marca">
            <img src={`${import.meta.env.BASE_URL}logo-portal-douglas.png`} alt="Portal Douglas" width={178} height={40} />
            <span>Redação</span>
          </Link>
          <button className="menu-alternar" aria-expanded={aberto} aria-controls="menu-itens" onClick={() => setAberto(!aberto)}>
            {aberto ? 'Fechar' : 'Menu'}
          </button>
        </div>
        <nav id="menu-itens" aria-label="Menu da redação" className="menu-itens">
          {redacao && (
            <>
              <Link to="/materias/nova" className="menu-novo">
                + Nova matéria
              </Link>
              <NavLink to="/materias" end>Matérias</NavLink>
              <NavLink to="/falecimentos/novo">Nota de falecimento</NavLink>
            </>
          )}
          {anuncios && <NavLink to="/anuncios">Anúncios</NavLink>}
          <a href="/" target="_blank" rel="noopener">
            Ver o portal ↗
          </a>
          <div className="menu-usuario">
            <span>{usuario.nome}</span>
            <button className="botao-link claro" onClick={() => void sair()}>
              Sair
            </button>
          </div>
        </nav>
      </header>
      <main className="conteudo">
        {redacao || anuncios ? (
          <Suspense fallback={<p className="carregando">Carregando…</p>}>
            <Outlet />
          </Suspense>
        ) : <p className="vazio">Sua conta ainda não tem acesso a nada no painel.</p>}
      </main>
    </div>
  );
}
