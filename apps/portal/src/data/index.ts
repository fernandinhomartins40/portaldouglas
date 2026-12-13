import { criarDadosExemplo } from './exemplo';
import { criarDadosHttp } from './http';
import type { PortalData } from './tipos';

export type * from './tipos';

/** PORTAL_DATA=exemplo usa as fixtures; qualquer outro valor (padrão: api) usa a API. */
export const dados: PortalData =
  process.env.PORTAL_DATA === 'exemplo' ? criarDadosExemplo() : criarDadosHttp();
