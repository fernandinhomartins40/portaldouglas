/**
 * Cria (ou atualiza a senha/papel de) um usuário. A senha vem do ambiente, nunca da linha de comando:
 *   SENHA='...' pnpm --filter @pd/api criar-usuario douglas@exemplo.com "Douglas Souza" dono
 */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { conectar, schema } from '@pd/db';
import { Login, PAPEIS, type Papel } from '@pd/shared';
import { gerarHashSenha } from '../sessoes.js';

const env = fileURLToPath(new URL('../../../../.env', import.meta.url));
if (existsSync(env)) process.loadEnvFile(env);

const [emailBruto, nome, papel = 'leitor'] = process.argv.slice(2);
const senha = process.env.SENHA ?? '';
if (!emailBruto || !nome || !PAPEIS.includes(papel as Papel) || senha.length < 10) {
  console.error(`Uso: SENHA='(10+ caracteres)' criar-usuario <email> <nome> <${PAPEIS.join('|')}>`);
  process.exit(1);
}
const { email } = Login.parse({ email: emailBruto, senha });
const conexao = conectar(process.env.DATABASE_URL, { max: 1 });
try {
  const senhaHash = await gerarHashSenha(senha);
  await conexao.db
    .insert(schema.usuarios)
    .values({ email, nome, papel: papel as Papel, senhaHash })
    .onConflictDoUpdate({ target: schema.usuarios.email, set: { nome, papel: papel as Papel, senhaHash } });
  console.info(`Usuário ${email} pronto (${papel}).`);
} finally {
  await conexao.fechar();
}
