/** Anúncios no painel: lista com números, cadastro, anunciantes, cobranças por Pix, relatório e configuração. */
import './anuncios.css';
import { NavLink, Route, Routes } from 'react-router';
import { Anunciantes } from './Anunciantes';
import { Cobrancas } from './Cobrancas';
import { Configuracao } from './Configuracao';
import { FormAnuncio } from './Formulario';
import { ListaAnuncios } from './Lista';
import { TelaRelatorio } from './Relatorio';

const ABAS = [
  ['/anuncios', 'Anúncios'],
  ['/anuncios/anunciantes', 'Anunciantes'],
  ['/anuncios/cobrancas', 'Cobranças'],
  ['/anuncios/relatorio', 'Relatório'],
  ['/anuncios/configuracao', 'Pix e período eleitoral'],
] as const;

export default function Anuncios() {
  return (
    <div className="an">
      <nav className="an-abas" aria-label="Seções de anúncios">
        {ABAS.map(([para, nome]) => (
          <NavLink key={para} to={para} end={para === '/anuncios'}>
            {nome}
          </NavLink>
        ))}
      </nav>
      <Routes>
        <Route index element={<ListaAnuncios />} />
        <Route path="novo" element={<FormAnuncio />} />
        <Route path="anunciantes" element={<Anunciantes />} />
        <Route path="cobrancas" element={<Cobrancas />} />
        <Route path="relatorio" element={<TelaRelatorio />} />
        <Route path="configuracao" element={<Configuracao />} />
        <Route path=":id" element={<FormAnuncio />} />
      </Routes>
    </div>
  );
}
