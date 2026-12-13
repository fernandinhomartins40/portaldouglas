/** Tokens de design do Portal Douglas (tabela em docs/AGENTES.md). */

export const cores = {
  azul: '#0D45C9',
  azulEscuro: '#0A3399',
  azulAtivo: '#2B5FDB',
  vermelhoPlantao: '#C4001A',
  texto: '#1B1E23',
  texto2: '#545B66',
  fundo: '#EEF0F3',
  linha: '#D5D9DF',
  publiFundo: '#FFF3D6',
  publiTexto: '#7A4B00',
  // Tons de apoio usados no esboço (docs/design/Main.dc.html e AppMateria.dc.html)
  superficie: '#FFFFFF',
  linhaClara: '#E3E6EA',
  textoResumo: '#454B55',
  textoMateria: '#2A2E35',
  textoSobreAzul: '#C9CDD4',
  bordaSobreAzul: '#6F8FE0',
  publiEspaco: '#F2E2BC',
  publiTitulo: '#3D2600',
  whatsapp: '#1F7A3A',
} as const;

export type NomeCor = keyof typeof cores;
export type Tema = Record<NomeCor, string>;

/** Escuro preparado, ainda não ligado na interface (PLANO 4.1: modo escuro). */
export const coresEscuro: Tema = {
  azul: '#5B8BFF',
  azulEscuro: '#0A1F5C',
  azulAtivo: '#2B5FDB',
  vermelhoPlantao: '#FF5A6E',
  texto: '#E8EAED',
  texto2: '#A9B0BB',
  fundo: '#121418',
  linha: '#2E333B',
  publiFundo: '#3A2E14',
  publiTexto: '#F5D48A',
  superficie: '#1B1E23',
  linhaClara: '#2A2E35',
  textoResumo: '#C3C8D0',
  textoMateria: '#DADDE2',
  textoSobreAzul: '#C9CDD4',
  bordaSobreAzul: '#6F8FE0',
  publiEspaco: '#4A3B1A',
  publiTitulo: '#FBE3B0',
  whatsapp: '#2E9E50',
};

export const fontes = {
  interface: 'Archivo',
  materia: 'Literata',
} as const;

/** azulEscuro -> --azul-escuro, texto2 -> --texto-2 */
export const nomeVar = (nome: string): string =>
  '--' + nome.replace(/([A-Z0-9])/g, '-$1').toLowerCase();

const bloco = (seletor: string, tema: Tema): string =>
  `${seletor}{${Object.entries(tema)
    .map(([k, v]) => `${nomeVar(k)}:${v}`)
    .join(';')}}`;

/** CSS com as variáveis: claro em :root, escuro em [data-tema="escuro"]. */
export const cssVariaveis = (): string =>
  bloco(':root', cores) + '\n' + bloco('[data-tema="escuro"]', coresEscuro);
