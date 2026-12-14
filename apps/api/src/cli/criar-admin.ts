/**
 * Cria (ou atualiza) o administrador do portal (papel "dono"). Rodar de novo para a mesma conta troca a
 * senha e zera o login em duas etapas (para quem perdeu o celular e os códigos de recuperação).
 *
 *   pnpm --filter @pd/api criar-admin "Douglas Souza" douglas@exemplo.com 'senha-forte'
 *   ADMIN_NOME=... ADMIN_EMAIL=... ADMIN_SENHA=... pnpm --filter @pd/api criar-admin
 *
 * Prefira as variáveis: a senha na linha de comando fica no histórico do terminal.
 */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { conectar, schema } from '@pd/db';
import { Login } from '@pd/shared';
import { gerarHashSenha } from '../sessoes.js';

const env = fileURLToPath(new URL('../../../../.env', import.meta.url));
if (existsSync(env)) process.loadEnvFile(env);

const [nomeArg, emailArg, senhaArg] = process.argv.slice(2).filter((a) => a !== '--');
const nome = (nomeArg ?? process.env.ADMIN_NOME ?? '').trim();
const emailBruto = emailArg ?? process.env.ADMIN_EMAIL ?? '';
const senha = senhaArg ?? process.env.ADMIN_SENHA ?? '';
const entrada = Login.safeParse({ email: emailBruto, senha });
if (!nome || !entrada.success || senha.length < 10) {
  console.error('Uso: criar-admin <nome> <email> <senha (10+ caracteres)>  (ou ADMIN_NOME, ADMIN_EMAIL, ADMIN_SENHA)');
  process.exit(1);
}
const { email } = entrada.data;
const conexao = conectar(process.env.DATABASE_URL, { max: 1 });
try {
  const senhaHash = await gerarHashSenha(senha);
  const zerar2fa = { totpSegredo: null, totpAtivadoEm: null, totpUltimoPasso: null, totpRecuperacao: [], desativadoEm: null };
  await conexao.db
    .insert(schema.usuarios)
    .values({ email, nome, papel: 'dono', senhaHash })
    .onConflictDoUpdate({ target: schema.usuarios.email, set: { nome, papel: 'dono', senhaHash, ...zerar2fa } });
  console.info(`Administrador ${email} pronto. No primeiro acesso ao painel, ele ativa o app autenticador.`);
} finally {
  await conexao.fechar();
}
