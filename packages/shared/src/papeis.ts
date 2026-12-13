/** Papéis e permissões. O papel fica no usuário; as permissões de cada papel ficam aqui. */
export const PAPEIS = ['dono', 'editor', 'assessoria', 'anunciante', 'leitor'] as const;
export type Papel = (typeof PAPEIS)[number];

export const PERMISSOES = [
  'materias:publicar',
  'materias:editar',
  'materias:enviar',
  'anuncios:gerir',
  'anuncios:proprios',
  'usuarios:gerir',
  'comentar',
] as const;
export type Permissao = (typeof PERMISSOES)[number];

export const PERMISSOES_DO_PAPEL: Record<Papel, readonly Permissao[]> = {
  dono: PERMISSOES,
  editor: ['materias:publicar', 'materias:editar', 'materias:enviar', 'comentar'],
  assessoria: ['materias:enviar', 'comentar'],
  anunciante: ['anuncios:proprios', 'comentar'],
  leitor: ['comentar'],
};

export const temPermissao = (papel: Papel, permissao: Permissao): boolean =>
  PERMISSOES_DO_PAPEL[papel].includes(permissao);
