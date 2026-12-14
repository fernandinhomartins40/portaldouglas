/**
 * IA da redação (papel editor ou dono):
 * - POST /api/redacao/ia/montar        { texto } → matéria pronta para revisar
 * - POST /api/redacao/ia/transcrever   multipart com o áudio → { texto }
 * - POST /api/redacao/ia/audio/:id     gera "Ouvir a matéria" em MIDIA_DIR/audio/<id>.mp3 (uma vez só) → { url }
 */
import { randomBytes } from 'node:crypto';
import { access, mkdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { asc, eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { schema, type BancoDados } from '@pd/db';
import { ErroIa, falar, lerConfigIa, LIMITE_TEXTO, montarMateria, textoParaOuvir, transcrever, type ConfigIa } from '@pd/ia';
import { NOME_COOKIE_SESSAO, type Papel } from '@pd/shared';
import { ErroHttp, validar } from '../erros.js';
import { carregarSessao } from '../sessoes.js';
import { etapaPendente } from './auth.js';

const PAPEIS_REDACAO: readonly Papel[] = ['dono', 'editor'];
/** Por IP, além do limite geral: cada chamada custa crédito no gateway. */
const LIMITE_IA = { max: 20, timeWindow: 60_000 };
// Igual ao client_max_body_size do nginx.
const LIMITE_AUDIO_BYTES = 20 * 1024 * 1024;

const Montar = z.object({ texto: z.string().trim().min(20, 'Cole um texto com pelo menos 20 caracteres.').max(LIMITE_TEXTO) });
const IdMateria = z.object({ id: z.string().uuid() });

/** Roda no onRequest: quem não é da redação não chega a mandar o corpo (até 20 MB) para a API ler. */
async function exigirRedacao(db: BancoDados, req: FastifyRequest): Promise<void> {
  const token = req.cookies[NOME_COOKIE_SESSAO];
  const sessao = token ? await carregarSessao(db, token) : null;
  if (!sessao) throw new ErroHttp('nao_autenticado');
  // Mesma regra do painel: editor e dono só passam com o código do app autenticador confirmado.
  if (etapaPendente(sessao)) throw new ErroHttp('sem_permissao', 'Confirme o código do app autenticador para continuar.');
  if (!PAPEIS_REDACAO.includes(sessao.usuario.papel)) throw new ErroHttp('sem_permissao');
}

// shortcut: usa os códigos de erro que já existem em @pd/shared (503 = banco_indisponivel, 502→interno)
// com mensagem própria; quando o shared ganhar `ia_indisponivel`, trocar aqui.
const naoConfigurado = (o_que: string) =>
  new ErroHttp('banco_indisponivel', `${o_que} não está configurada neste servidor. Avise o administrador.`);

function erroDaIa(req: FastifyRequest, e: unknown): never {
  if (e instanceof ErroIa) {
    req.log.warn({ tipo: e.tipo, detalhe: e.detalhe }, 'falha na IA');
    throw new ErroHttp(e.tipo === 'indisponivel' ? 'banco_indisponivel' : 'interno', e.message);
  }
  throw e;
}

export function rotasIa(
  app: FastifyInstance,
  db: BancoDados,
  opcoes: { ia?: ConfigIa; midiaDir?: string | null } = {},
): void {
  const ia = opcoes.ia ?? lerConfigIa();
  const midiaDir = opcoes.midiaDir === undefined ? process.env.MIDIA_DIR || null : opcoes.midiaDir;
  const onRequest = (req: FastifyRequest) => exigirRedacao(db, req);

  app.post('/api/redacao/ia/montar', { onRequest, bodyLimit: 128 * 1024, config: { rateLimit: LIMITE_IA } }, async (req) => {
    if (!ia.chat) throw naoConfigurado('A IA da redação');
    const { texto } = validar(Montar, req.body);
    const [cidades, editorias] = await Promise.all([
      db.select({ slug: schema.cidades.slug, nome: schema.cidades.nome }).from(schema.cidades).orderBy(asc(schema.cidades.nome)),
      db.select({ slug: schema.editorias.slug, nome: schema.editorias.nome }).from(schema.editorias).orderBy(asc(schema.editorias.ordem)),
    ]);
    // Matéria de anunciante não sai da IA: a editoria fica só para quem marca "patrocinada".
    const escolhiveis = editorias.filter((e) => e.slug !== 'informacao-publicitaria');
    return montarMateria(ia.chat, texto, { cidades, editorias: escolhiveis }).catch((e) => erroDaIa(req, e));
  });

  // Multipart só aqui: o corpo chega inteiro (até 20 MB) e o próprio Node lê o formulário.
  app.register(async (sub) => {
    sub.addContentTypeParser('multipart/form-data', { parseAs: 'buffer', bodyLimit: LIMITE_AUDIO_BYTES }, (_req, corpo, feito) =>
      feito(null, corpo),
    );
    sub.post('/api/redacao/ia/transcrever', { onRequest, bodyLimit: LIMITE_AUDIO_BYTES, config: { rateLimit: LIMITE_IA } }, async (req) => {
      if (!ia.voz) throw naoConfigurado('A transcrição de áudio');
      const tipo = req.headers['content-type'] ?? '';
      if (!Buffer.isBuffer(req.body) || !tipo.startsWith('multipart/form-data')) throw new ErroHttp('validacao', 'Envie o áudio num formulário (multipart).');
      const form = await new Response(req.body, { headers: { 'content-type': tipo } }).formData().catch(() => null);
      const arquivo = form && [...form.values()].find((v): v is File => typeof v !== 'string');
      if (!arquivo || arquivo.size === 0) throw new ErroHttp('validacao', 'Não recebemos o arquivo de áudio.');
      if (arquivo.type && !/^(audio|video)\//.test(arquivo.type) && arquivo.type !== 'application/octet-stream')
        throw new ErroHttp('validacao', 'O arquivo enviado não é de áudio.');
      const texto = await transcrever(ia.voz, arquivo, arquivo.name || 'audio.ogg').catch((e) => erroDaIa(req, e));
      return { texto };
    });
  });

  // Uma geração por matéria ao mesmo tempo; o arquivo pronto não é gerado de novo.
  const gerando = new Map<string, Promise<void>>();
  app.post('/api/redacao/ia/audio/:id', { onRequest, config: { rateLimit: LIMITE_IA } }, async (req) => {
    if (!ia.voz) throw naoConfigurado('A voz da IA');
    if (!midiaDir) throw naoConfigurado('A pasta de mídia (MIDIA_DIR)');
    const { id } = validar(IdMateria, req.params);
    const url = `/midia/audio/${id}.mp3`;
    const destino = join(midiaDir, 'audio', `${id}.mp3`);
    if (await access(destino).then(() => true, () => false)) return { url, gerado: false };

    let tarefa = gerando.get(id);
    if (!tarefa) {
      // Entra no mapa antes de qualquer await: o segundo pedido simultâneo espera o primeiro.
      tarefa = (async () => {
        const [m] = await db
          .select({ titulo: schema.materias.titulo, corpoHtml: schema.materias.corpoHtml })
          .from(schema.materias)
          .where(eq(schema.materias.id, id))
          .limit(1);
        if (!m) throw new ErroHttp('nao_encontrado');
        const mp3 = await falar(ia.voz!, textoParaOuvir(m));
        await mkdir(join(midiaDir, 'audio'), { recursive: true });
        // Escreve ao lado e renomeia: o nginx nunca serve arquivo pela metade.
        const temp = `${destino}.${randomBytes(4).toString('hex')}.tmp`;
        await writeFile(temp, mp3);
        await rename(temp, destino);
      })().finally(() => gerando.delete(id));
      gerando.set(id, tarefa);
    }
    await tarefa.catch((e) => erroDaIa(req, e));
    return { url, gerado: true };
  });
}
