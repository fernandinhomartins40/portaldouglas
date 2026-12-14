/**
 * /api/anuncios: gestão de anúncios e anunciantes (permissão anuncios:gerir), arte, período eleitoral,
 * cobranças (Pix manual e, se configurado, Asaas) e relatório por anunciante (JSON e PDF).
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { and, asc, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import QRCode from 'qrcode';
import { z } from 'zod';
import { schema, type BancoDados } from '@pd/db';
import { NOME_COOKIE_SESSAO, POSICOES_ANUNCIO, temPermissao } from '@pd/shared';
import type { Config } from '../config.js';
import { ErroHttp, validar } from '../erros.js';
import { carregarSessao } from '../sessoes.js';
import { criarClienteAsaasHttp, EVENTOS_CANCELADO, EVENTOS_PAGO, referenciaCobranca, type ClienteAsaas } from './anuncios-asaas.js';
import { gerarPdfRelatorio, reais, type Relatorio } from './anuncios-pdf.js';
import { gerarBrCode, normalizarChave, novoTxid, semAcento } from './anuncios-pix.js';
import { diaBrasilia, periodoEleitoralAtivo, rotasAnunciosPublicas } from './anuncios-publico.js';

const { anuncios, anunciantes, anuncioContagens, anuncioCobrancas, periodosEleitorais, configuracaoPix, asaasEventos } = schema;

/* ---------------------------------------------------------------- entradas */

const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use letras minúsculas, números e hífen.').max(80);
const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida.');
const digitos = (min: number, max: number, msg: string) =>
  z
    .string()
    .transform((v) => v.replace(/\D/g, ''))
    .refine((v) => v.length >= min && v.length <= max, msg);
/** Celular brasileiro com ou sem o 55 na frente; guarda com o 55. */
const whatsapp = digitos(10, 13, 'WhatsApp inválido: use DDD e número.').transform((v) => (v.length <= 11 ? `55${v}` : v));
const vazioViraNull = (v: unknown) => (v === '' ? null : v);

const AnuncianteEntrada = z.object({
  nome: z.string().trim().min(2, 'Informe o nome.').max(120),
  contato: z.string().trim().max(200).default(''),
  whatsapp: z.preprocess(vazioViraNull, whatsapp.nullable()).default(null),
  documento: z.preprocess(vazioViraNull, digitos(11, 14, 'CPF ou CNPJ inválido.').nullable()).default(null),
});

const AnuncioEntrada = z
  .object({
    slug: slug.optional(),
    anuncianteId: z.number().int().positive('Escolha o anunciante.'),
    texto: z.string().trim().min(2, 'Escreva o que está na arte.').max(500),
    imagemUrl: z.string().regex(/^(\/|https:\/\/)/, 'Envie a arte.').max(500),
    largura: z.number().int().min(50).max(4000),
    altura: z.number().int().min(50).max(4000),
    link: z.preprocess(vazioViraNull, z.string().regex(/^(https?:\/\/|tel:\+?\d)/, 'Link precisa começar com https:// ou tel:').max(500).nullable()).default(null),
    whatsapp: z.preprocess(vazioViraNull, whatsapp.nullable()).default(null),
    posicao: z.enum(POSICOES_ANUNCIO),
    tipo: z.enum(['comercial', 'institucional']).default('comercial'),
    cidades: z.array(slug).max(50).default([]),
    editorias: z.array(slug).max(50).default([]),
    inicio: z.preprocess(vazioViraNull, dia.nullable()).default(null),
    fim: z.preprocess(vazioViraNull, dia.nullable()).default(null),
    ordem: z.number().int().default(0),
    ativo: z.boolean().default(true),
  })
  .refine((a) => !a.inicio || !a.fim || a.inicio <= a.fim, { message: 'O fim vem depois do início.', path: ['fim'] });

const PeriodoEntrada = z
  .object({ nome: z.string().trim().min(2).max(120), inicio: dia, fim: dia })
  .refine((p) => p.inicio <= p.fim, { message: 'O fim vem depois do início.', path: ['fim'] });

const PixEntrada = z.object({
  chave: z.string().trim().min(1, 'Informe a chave Pix.').max(100),
  nome: z.string().trim().min(2, 'Informe o nome de quem recebe.').max(100),
  cidade: z.string().trim().min(2, 'Informe a cidade.').max(60),
});

const CobrancaEntrada = z
  .object({
    anuncioId: z.number().int().positive(),
    valorCentavos: z.number().int().min(100, 'Valor mínimo de R$ 1,00.').max(10_000_000),
    inicio: dia,
    fim: dia,
    metodo: z.enum(['pix_manual', 'asaas']).default('pix_manual'),
  })
  .refine((c) => c.inicio <= c.fim, { message: 'O fim vem depois do início.', path: ['fim'] });

const PagaEntrada = z.object({ pagaEm: dia, observacao: z.string().trim().max(500).default('') });
const Id = z.object({ id: z.coerce.number().int().positive() });
const IdUuid = z.object({ id: z.string().uuid() });
const ConsultaPeriodo = z.object({ de: dia.optional(), ate: dia.optional() });
const ConsultaRelatorio = z.object({ anuncianteId: z.coerce.number().int().positive(), de: dia, ate: dia });

/* ---------------------------------------------------------------- ajuda */

/** Início e fim de um dia de Brasília (UTC−3, sem horário de verão desde 2019). */
export const inicioDoDia = (d: string) => new Date(`${d}T00:00:00.000-03:00`);
export const fimDoDia = (d: string) => new Date(new Date(`${d}T00:00:00.000-03:00`).getTime() + 24 * 60 * 60_000);

const ultimos30 = (agora: Date) => ({ de: diaBrasilia(new Date(agora.getTime() - 29 * 86_400_000)), ate: diaBrasilia(agora) });

export const criarSlug = (t: string) =>
  semAcento(t)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'anuncio';

const TIPOS_ARTE: Record<string, { ext: string; assinatura: (b: Buffer) => boolean }> = {
  'image/png': { ext: 'png', assinatura: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  'image/jpeg': { ext: 'jpg', assinatura: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/webp': { ext: 'webp', assinatura: (b) => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' },
  'image/gif': { ext: 'gif', assinatura: (b) => b.toString('ascii', 0, 4) === 'GIF8' },
};
export const MAX_ARTE = 2 * 1024 * 1024;

const linhaAnuncio = (a: typeof anuncios.$inferSelect) => ({
  ...a,
  inicio: a.inicio ? diaBrasilia(a.inicio) : null,
  // fim guardado como o instante em que acaba (meia-noite do dia seguinte): devolve o último dia.
  fim: a.fim ? diaBrasilia(new Date(a.fim.getTime() - 1)) : null,
  criadoEm: a.criadoEm.toISOString(),
});

/* ---------------------------------------------------------------- rotas */

export function rotasAnuncios(app: FastifyInstance, db: BancoDados, config: Config, opcoes: { asaas?: ClienteAsaas } = {}): void {
  rotasAnunciosPublicas(app, db);
  const asaas = config.asaas ? (opcoes.asaas ?? criarClienteAsaasHttp(config.asaas)) : null;

  async function exigirGestor(req: FastifyRequest) {
    const token = req.cookies[NOME_COOKIE_SESSAO];
    const sessao = token ? await carregarSessao(db, token) : null;
    if (!sessao) throw new ErroHttp('nao_autenticado');
    if (!temPermissao(sessao.usuario.papel, 'anuncios:gerir')) throw new ErroHttp('sem_permissao');
    return sessao.usuario;
  }

  /** Institucional não pode ser ligado no período eleitoral. */
  async function conferirEleitoral(tipo: string, ativo: boolean) {
    if (tipo !== 'institucional' || !ativo) return;
    const p = await periodoEleitoralAtivo(db, new Date());
    if (p) {
      const msg = `Período eleitoral (${p.nome}): publicidade institucional não pode ser ativada até ${p.fim.split('-').reverse().join('/')}.`;
      throw new ErroHttp('validacao', msg, { ativo: msg });
    }
  }

  app.register(async (gestao) => {
    gestao.addHook('onRequest', async (req) => {
      await exigirGestor(req);
    });

    /* anunciantes */
    gestao.get('/api/anuncios/anunciantes', async () =>
      db
        .select({
          id: anunciantes.id,
          nome: anunciantes.nome,
          contato: anunciantes.contato,
          whatsapp: anunciantes.whatsapp,
          documento: anunciantes.documento,
          anuncios: sql<number>`(select count(*)::int from ${anuncios} where ${anuncios.anuncianteId} = ${anunciantes.id})`,
        })
        .from(anunciantes)
        .orderBy(asc(anunciantes.nome)),
    );

    gestao.post('/api/anuncios/anunciantes', async (req, reply) => {
      const d = validar(AnuncianteEntrada, req.body);
      const [a] = await db.insert(anunciantes).values(d).onConflictDoNothing().returning();
      if (!a) throw new ErroHttp('validacao', 'Já existe um anunciante com esse nome.', { nome: 'Já existe um anunciante com esse nome.' });
      return reply.status(201).send(a);
    });

    gestao.put('/api/anuncios/anunciantes/:id', async (req) => {
      const { id } = validar(Id, req.params);
      const d = validar(AnuncianteEntrada, req.body);
      return db.transaction(async (tx) => {
        const [a] = await tx.update(anunciantes).set(d).where(eq(anunciantes.id, id)).returning();
        if (!a) throw new ErroHttp('nao_encontrado', 'Anunciante não encontrado.');
        await tx.update(anuncios).set({ anunciante: a.nome }).where(eq(anuncios.anuncianteId, id));
        return a;
      });
    });

    /* anúncios */
    gestao.get('/api/anuncios', async (req) => {
      const q = validar(ConsultaPeriodo, req.query);
      const { de, ate } = { ...ultimos30(new Date()), ...q };
      const numeros = db
        .select({
          anuncioId: anuncioContagens.anuncioId,
          visualizacoes: sql<number>`sum(${anuncioContagens.visualizacoes})::int`.as('visualizacoes'),
          cliques: sql<number>`sum(${anuncioContagens.cliques})::int`.as('cliques'),
        })
        .from(anuncioContagens)
        .where(and(gte(anuncioContagens.dia, de), lte(anuncioContagens.dia, ate)))
        .groupBy(anuncioContagens.anuncioId)
        .as('numeros');
      const linhas = await db
        .select({ a: anuncios, visualizacoes: numeros.visualizacoes, cliques: numeros.cliques })
        .from(anuncios)
        .leftJoin(numeros, eq(numeros.anuncioId, anuncios.id))
        .orderBy(asc(anuncios.posicao), asc(anuncios.ordem), asc(anuncios.id));
      const eleitoral = await periodoEleitoralAtivo(db, new Date());
      return {
        de,
        ate,
        periodoEleitoral: eleitoral,
        itens: linhas.map((l) => ({ ...linhaAnuncio(l.a), visualizacoes: l.visualizacoes ?? 0, cliques: l.cliques ?? 0 })),
      };
    });

    async function salvarAnuncio(id: number | null, corpo: unknown) {
      const d = validar(AnuncioEntrada, corpo);
      await conferirEleitoral(d.tipo, d.ativo);
      const [dono] = await db.select().from(anunciantes).where(eq(anunciantes.id, d.anuncianteId));
      if (!dono) throw new ErroHttp('validacao', 'Anunciante não encontrado.', { anuncianteId: 'Anunciante não encontrado.' });
      const valores = {
        ...d,
        anunciante: dono.nome,
        inicio: d.inicio ? inicioDoDia(d.inicio) : null,
        fim: d.fim ? fimDoDia(d.fim) : null,
      };
      if (id === null) {
        const base = d.slug ?? `${criarSlug(dono.nome)}-${d.posicao}`;
        for (let n = 1; n < 50; n++) {
          const [a] = await db
            .insert(anuncios)
            .values({ ...valores, slug: n === 1 ? base : `${base}-${n}` })
            .onConflictDoNothing({ target: anuncios.slug })
            .returning();
          if (a) return linhaAnuncio(a);
          if (d.slug) break;
        }
        throw new ErroHttp('validacao', 'Já existe um anúncio com esse endereço.', { slug: 'Já existe um anúncio com esse endereço.' });
      }
      const { slug: _ignorado, ...semSlug } = valores;
      const [a] = await db.update(anuncios).set(semSlug).where(eq(anuncios.id, id)).returning();
      if (!a) throw new ErroHttp('nao_encontrado', 'Anúncio não encontrado.');
      return linhaAnuncio(a);
    }

    gestao.post('/api/anuncios', async (req, reply) => reply.status(201).send(await salvarAnuncio(null, req.body)));
    gestao.put('/api/anuncios/:id', async (req) => salvarAnuncio(validar(Id, req.params).id, req.body));

    /* arte: corpo cru da imagem (Content-Type image/png|jpeg|webp|gif), até 2 MB */
    gestao.register(async (upload) => {
      const ERRO_ARTE = 'Envie uma imagem PNG, JPG, WebP ou GIF de até 2 MB.';
      upload.setErrorHandler((erro, _req, reply) => {
        const e = erro instanceof ErroHttp ? erro : erro.statusCode === 413 ? new ErroHttp('validacao', ERRO_ARTE) : null;
        if (!e) throw erro;
        return reply.status(e.status).send(e.corpo());
      });
      upload.addContentTypeParser(Object.keys(TIPOS_ARTE), { parseAs: 'buffer', bodyLimit: MAX_ARTE }, (_req, corpo, feito) => feito(null, corpo));
      upload.post('/api/anuncios/arte', { bodyLimit: MAX_ARTE }, async (req, reply) => {
        const tipo = TIPOS_ARTE[String(req.headers['content-type']).split(';')[0]!.trim()];
        const corpo = req.body as Buffer;
        if (!tipo || !Buffer.isBuffer(corpo) || !tipo.assinatura(corpo))
          throw new ErroHttp('validacao', ERRO_ARTE);
        const nome = `${createHash('sha256').update(corpo).digest('hex').slice(0, 32)}.${tipo.ext}`;
        const pasta = join(config.midiaDir, 'anuncios');
        await mkdir(pasta, { recursive: true });
        await writeFile(join(pasta, nome), corpo);
        return reply.status(201).send({ url: `/midia/anuncios/${nome}` });
      });
    });

    /* período eleitoral */
    gestao.get('/api/anuncios/periodos-eleitorais', async () => db.select().from(periodosEleitorais).orderBy(desc(periodosEleitorais.inicio)));
    gestao.post('/api/anuncios/periodos-eleitorais', async (req, reply) => {
      const [p] = await db.insert(periodosEleitorais).values(validar(PeriodoEntrada, req.body)).returning();
      return reply.status(201).send(p);
    });
    gestao.delete('/api/anuncios/periodos-eleitorais/:id', async (req, reply) => {
      await db.delete(periodosEleitorais).where(eq(periodosEleitorais.id, validar(Id, req.params).id));
      return reply.status(204).send();
    });

    /* Pix manual: dados do recebedor */
    gestao.get('/api/anuncios/pix', async () => {
      const [c] = await db.select().from(configuracaoPix).where(eq(configuracaoPix.id, 1));
      return { pix: c ? { chave: c.chave, nome: c.nome, cidade: c.cidade, tipo: normalizarChave(c.chave)?.tipo ?? null } : null, asaas: !!asaas };
    });
    gestao.put('/api/anuncios/pix', async (req) => {
      const d = validar(PixEntrada, req.body);
      const chave = normalizarChave(d.chave);
      if (!chave) throw new ErroHttp('validacao', 'Chave Pix inválida.', { chave: 'Use CPF, CNPJ, e-mail, celular com DDD ou a chave aleatória.' });
      const valores = { id: 1, chave: chave.chave, nome: d.nome, cidade: d.cidade, atualizadoEm: new Date() };
      await db.insert(configuracaoPix).values(valores).onConflictDoUpdate({ target: configuracaoPix.id, set: valores });
      return { pix: { chave: chave.chave, nome: d.nome, cidade: d.cidade, tipo: chave.tipo }, asaas: !!asaas };
    });

    /* cobranças */
    const colunasCobranca = {
      c: anuncioCobrancas,
      anuncio: { id: anuncios.id, slug: anuncios.slug, texto: anuncios.texto, posicao: anuncios.posicao },
      anunciante: { id: anunciantes.id, nome: anunciantes.nome, whatsapp: anunciantes.whatsapp },
    };
    type LinhaCobranca = {
      c: typeof anuncioCobrancas.$inferSelect;
      anuncio: { id: number; slug: string; texto: string; posicao: string };
      anunciante: { id: number; nome: string; whatsapp: string | null } | null;
    };
    const buscarCobrancas = () =>
      db.select(colunasCobranca).from(anuncioCobrancas).innerJoin(anuncios, eq(anuncios.id, anuncioCobrancas.anuncioId)).leftJoin(anunciantes, eq(anunciantes.id, anuncios.anuncianteId)).$dynamic();

    async function paraCobranca(l: LinhaCobranca) {
      const { c } = l;
      const periodo = `${diaBrasilia(c.inicio).split('-').reverse().join('/')} a ${diaBrasilia(new Date(c.fim.getTime() - 1)).split('-').reverse().join('/')}`;
      const mensagem = [
        `Olá, ${l.anunciante?.nome ?? ''}! Segue a cobrança do seu anúncio no Portal Douglas.`,
        `Período: ${periodo}`,
        `Valor: ${reais(c.valorCentavos)}`,
        '',
        'Pix copia e cola:',
        c.pixCopiaECola,
      ].join('\n');
      return {
        id: c.id,
        metodo: c.metodo,
        txid: c.txid,
        valorCentavos: c.valorCentavos,
        inicio: diaBrasilia(c.inicio),
        fim: diaBrasilia(new Date(c.fim.getTime() - 1)),
        status: c.status,
        pagaEm: c.pagaEm ? diaBrasilia(c.pagaEm) : null,
        observacao: c.observacao,
        criadoEm: c.criadoEm.toISOString(),
        anuncio: l.anuncio,
        anunciante: l.anunciante,
        pixCopiaECola: c.pixCopiaECola,
        qrCode: await QRCode.toDataURL(c.pixCopiaECola, { errorCorrectionLevel: 'M', margin: 2, width: 320 }),
        whatsappUrl: l.anunciante?.whatsapp ? `https://wa.me/${l.anunciante.whatsapp}?text=${encodeURIComponent(mensagem)}` : null,
      };
    }
    async function umaCobranca(id: string) {
      const [l] = await buscarCobrancas().where(eq(anuncioCobrancas.id, id));
      if (!l) throw new ErroHttp('nao_encontrado', 'Cobrança não encontrada.');
      return paraCobranca(l);
    }

    gestao.get('/api/anuncios/cobrancas', async (req) => {
      const q = validar(z.object({ anuncianteId: z.coerce.number().int().positive().optional() }), req.query);
      const linhas = await buscarCobrancas()
        .where(q.anuncianteId ? eq(anuncios.anuncianteId, q.anuncianteId) : undefined)
        .orderBy(desc(anuncioCobrancas.criadoEm))
        .limit(200);
      return Promise.all(linhas.map(paraCobranca));
    });

    gestao.get('/api/anuncios/cobrancas/:id', async (req) => umaCobranca(validar(IdUuid, req.params).id));

    gestao.post('/api/anuncios/cobrancas', async (req, reply) => {
      const d = validar(CobrancaEntrada, req.body);
      const [a] = await db.select().from(anuncios).where(eq(anuncios.id, d.anuncioId));
      if (!a) throw new ErroHttp('validacao', 'Anúncio não encontrado.', { anuncioId: 'Anúncio não encontrado.' });
      await conferirEleitoral(a.tipo, true);
      const txid = novoTxid();
      const base = { anuncioId: a.id, txid, valorCentavos: d.valorCentavos, inicio: inicioDoDia(d.inicio), fim: fimDoDia(d.fim) };
      let id: string;
      if (d.metodo === 'asaas') {
        if (!asaas) throw new ErroHttp('validacao', 'A cobrança pelo Asaas não está ligada. Use o Pix manual.');
        const [dono] = await db.select().from(anunciantes).where(eq(anunciantes.id, a.anuncianteId ?? 0));
        if (!dono?.documento) throw new ErroHttp('validacao', 'Cadastre o CPF ou CNPJ do anunciante para cobrar pelo Asaas.');
        const [nova] = await db.insert(anuncioCobrancas).values({ ...base, metodo: 'asaas', pixCopiaECola: '' }).returning();
        const ref = referenciaCobranca(nova!.id);
        const cliente = await asaas.criarCliente({ name: dono.nome, cpfCnpj: dono.documento, externalReference: `portaldouglas:anunciante:${dono.id}`, ...(dono.whatsapp ? { mobilePhone: dono.whatsapp.slice(2) } : {}) });
        const pag = await asaas.criarCobranca({ customer: cliente.id, billingType: 'PIX', value: d.valorCentavos / 100, dueDate: d.inicio, description: `Anúncio no Portal Douglas: ${a.texto.slice(0, 80)}`, externalReference: ref });
        const qr = await asaas.qrCodePix(pag.id);
        await db.update(anuncioCobrancas).set({ asaasPaymentId: pag.id, pixCopiaECola: qr.payload }).where(eq(anuncioCobrancas.id, nova!.id));
        id = nova!.id;
      } else {
        const [pix] = await db.select().from(configuracaoPix).where(eq(configuracaoPix.id, 1));
        if (!pix) throw new ErroHttp('validacao', 'Cadastre a chave Pix em Configuração do Pix antes de cobrar.');
        const payload = gerarBrCode({ chave: pix.chave, nome: pix.nome, cidade: pix.cidade, valorCentavos: d.valorCentavos, txid });
        const [nova] = await db.insert(anuncioCobrancas).values({ ...base, pixCopiaECola: payload }).returning();
        id = nova!.id;
      }
      return reply.status(201).send(await umaCobranca(id));
    });

    gestao.post('/api/anuncios/cobrancas/:id/paga', async (req) => {
      const { id } = validar(IdUuid, req.params);
      const d = validar(PagaEntrada, req.body);
      await marcarPaga(id, inicioDoDia(d.pagaEm), d.observacao);
      return umaCobranca(id);
    });

    gestao.post('/api/anuncios/cobrancas/:id/cancelar', async (req) => {
      const { id } = validar(IdUuid, req.params);
      const [c] = await db.update(anuncioCobrancas).set({ status: 'cancelada' }).where(and(eq(anuncioCobrancas.id, id), eq(anuncioCobrancas.status, 'pendente'))).returning();
      if (!c) throw new ErroHttp('validacao', 'Só cobrança pendente pode ser cancelada.');
      return umaCobranca(id);
    });

    /* relatório */
    gestao.get('/api/anuncios/relatorio', async (req) => montarRelatorio(validar(ConsultaRelatorio, req.query)));
    gestao.get('/api/anuncios/relatorio.pdf', async (req, reply) => {
      const r = await montarRelatorio(validar(ConsultaRelatorio, req.query));
      const pdf = await gerarPdfRelatorio(r);
      const arquivo = `relatorio-${criarSlug(r.anunciante.nome)}-${r.de}-a-${r.ate}.pdf`;
      return reply.type('application/pdf').header('content-disposition', `attachment; filename="${arquivo}"`).send(pdf);
    });
  });

  /**
   * Marca paga e põe o anúncio no ar no período pago (junta com o período que já tinha).
   * Idempotente: a segunda chamada não muda nada. No período eleitoral, institucional não é ligado.
   */
  async function marcarPaga(id: string, pagaEm: Date, observacao: string): Promise<boolean> {
    return db.transaction(async (tx) => {
      const [c] = await tx
        .update(anuncioCobrancas)
        .set({ status: 'paga', pagaEm, observacao })
        .where(and(eq(anuncioCobrancas.id, id), inArray(anuncioCobrancas.status, ['pendente', 'cancelada'])))
        .returning();
      if (!c) {
        const [existe] = await tx.select({ id: anuncioCobrancas.id }).from(anuncioCobrancas).where(eq(anuncioCobrancas.id, id));
        if (!existe) throw new ErroHttp('nao_encontrado', 'Cobrança não encontrada.');
        return false;
      }
      const [a] = await tx.select({ tipo: anuncios.tipo }).from(anuncios).where(eq(anuncios.id, c.anuncioId));
      const bloqueado = a?.tipo === 'institucional' && !!(await periodoEleitoralAtivo(db, new Date()));
      await tx
        .update(anuncios)
        .set({
          ...(bloqueado ? {} : { ativo: true }),
          inicio: sql`least(${anuncios.inicio}, ${c.inicio.toISOString()}::timestamptz)`,
          fim: sql`greatest(${anuncios.fim}, ${c.fim.toISOString()}::timestamptz)`,
        })
        .where(eq(anuncios.id, c.anuncioId));
      return true;
    });
  }

  async function montarRelatorio(q: z.infer<typeof ConsultaRelatorio>): Promise<Relatorio> {
    const [dono] = await db.select({ id: anunciantes.id, nome: anunciantes.nome }).from(anunciantes).where(eq(anunciantes.id, q.anuncianteId));
    if (!dono) throw new ErroHttp('nao_encontrado', 'Anunciante não encontrado.');
    const noPeriodo = and(eq(anuncios.anuncianteId, dono.id), gte(anuncioContagens.dia, q.de), lte(anuncioContagens.dia, q.ate));
    const soma = { visualizacoes: sql<number>`coalesce(sum(${anuncioContagens.visualizacoes}), 0)::int`, cliques: sql<number>`coalesce(sum(${anuncioContagens.cliques}), 0)::int` };
    const [porAnuncio, porDia, cobrancas] = await Promise.all([
      db
        .select({ slug: anuncios.slug, texto: anuncios.texto, posicao: anuncios.posicao, ...soma })
        .from(anuncios)
        .leftJoin(anuncioContagens, and(eq(anuncioContagens.anuncioId, anuncios.id), gte(anuncioContagens.dia, q.de), lte(anuncioContagens.dia, q.ate)))
        .where(eq(anuncios.anuncianteId, dono.id))
        .groupBy(anuncios.id)
        .orderBy(asc(anuncios.posicao), asc(anuncios.id)),
      db
        .select({ dia: anuncioContagens.dia, ...soma })
        .from(anuncioContagens)
        .innerJoin(anuncios, eq(anuncios.id, anuncioContagens.anuncioId))
        .where(noPeriodo)
        .groupBy(anuncioContagens.dia)
        .orderBy(asc(anuncioContagens.dia)),
      // Cobranças cujo período cruza o do relatório.
      db
        .select({ c: anuncioCobrancas, anuncio: anuncios.texto })
        .from(anuncioCobrancas)
        .innerJoin(anuncios, eq(anuncios.id, anuncioCobrancas.anuncioId))
        .where(and(eq(anuncios.anuncianteId, dono.id), lte(anuncioCobrancas.inicio, fimDoDia(q.ate)), gte(anuncioCobrancas.fim, inicioDoDia(q.de))))
        .orderBy(asc(anuncioCobrancas.inicio)),
    ]);
    const total = porAnuncio.reduce((t, a) => ({ visualizacoes: t.visualizacoes + a.visualizacoes, cliques: t.cliques + a.cliques }), { visualizacoes: 0, cliques: 0 });
    const lista = cobrancas.map(({ c, anuncio }) => ({
      id: c.id,
      anuncio: anuncio.slice(0, 60),
      valorCentavos: c.valorCentavos,
      inicio: diaBrasilia(c.inicio),
      fim: diaBrasilia(new Date(c.fim.getTime() - 1)),
      status: c.status,
      pagaEm: c.pagaEm ? diaBrasilia(c.pagaEm) : null,
      observacao: c.observacao,
    }));
    return {
      anunciante: dono,
      de: q.de,
      ate: q.ate,
      total,
      anuncios: porAnuncio,
      dias: porDia,
      cobrancas: lista,
      totalPagoCentavos: lista.filter((c) => c.status === 'paga').reduce((s, c) => s + c.valorCentavos, 0),
    };
  }

  /* webhook do Asaas: token no cabeçalho, idempotente pelo id do evento */
  if (config.asaas) {
    const token = Buffer.from(config.asaas.webhookToken);
    app.post('/api/webhooks/asaas-anuncios', async (req) => {
      const recebido = Buffer.from(String(req.headers['asaas-access-token'] ?? ''));
      if (recebido.length !== token.length || !timingSafeEqual(recebido, token)) throw new ErroHttp('nao_autenticado');
      const corpo = validar(
        z.object({ id: z.string().min(1).max(200), event: z.string().max(100), payment: z.object({ id: z.string(), externalReference: z.string().nullish() }).passthrough().optional() }),
        req.body,
      );
      // Conta do Asaas pode ser compartilhada: evento de cobrança que não é nossa responde 200 sem gravar.
      const [c] = corpo.payment ? await db.select().from(anuncioCobrancas).where(eq(anuncioCobrancas.asaasPaymentId, corpo.payment.id)) : [];
      if (!c) return { ok: true };
      const [novo] = await db.insert(asaasEventos).values({ id: corpo.id, evento: corpo.event }).onConflictDoNothing().returning();
      if (!novo) return { ok: true, repetido: true };
      try {
        let resultado = 'ignorado';
        if (EVENTOS_PAGO.has(corpo.event)) resultado = (await marcarPaga(c.id, new Date(), 'Pago pelo Asaas')) ? 'paga' : 'sem_mudanca';
        else if (EVENTOS_CANCELADO.has(corpo.event)) {
          await db.update(anuncioCobrancas).set({ status: 'cancelada' }).where(and(eq(anuncioCobrancas.id, c.id), eq(anuncioCobrancas.status, 'pendente')));
          resultado = 'cancelada';
        }
        await db.update(asaasEventos).set({ resultado }).where(eq(asaasEventos.id, corpo.id));
        return { ok: true };
      } catch (e) {
        // Apaga o registro para o Asaas reenviar e processarmos de novo.
        await db.delete(asaasEventos).where(eq(asaasEventos.id, corpo.id));
        throw e;
      }
    });
  }
}
