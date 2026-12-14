import { existsSync } from 'node:fs';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { criarBancoTeste, type BancoTeste } from './teste.js';
import { anunciantes, anuncios, cidades, editorias } from './schema.js';
import { ANUNCIOS, semear } from './seed.js';

let banco: BancoTeste;
beforeAll(async () => {
  banco = await criarBancoTeste();
});
afterAll(() => banco.fechar());

it('seed é idempotente', async () => {
  await semear(banco.db);
  await semear(banco.db);
  expect(await banco.db.$count(cidades)).toBe(14);
  expect(await banco.db.$count(editorias)).toBe(12);
  expect(await banco.db.$count(anuncios)).toBe(ANUNCIOS.length);
});

it('seed não religa anúncio desligado no portal', async () => {
  await banco.db.update(anuncios).set({ ativo: false }).where(eq(anuncios.slug, 'dubena-faixa'));
  await semear(banco.db);
  const [a] = await banco.db.select().from(anuncios).where(eq(anuncios.slug, 'dubena-faixa'));
  expect(a!.ativo).toBe(false);
});

it('todo anúncio do seed tem a imagem no portal', () => {
  for (const a of ANUNCIOS) expect(existsSync(new URL(`../../../apps/portal/public${a.imagemUrl}`, import.meta.url)), a.slug).toBe(true);
});

it('seed liga anunciantes uma vez só e não desfaz o tipo escolhido no painel', async () => {
  const [pref] = await banco.db.select().from(anuncios).where(eq(anuncios.slug, 'prefeitura-laranjal-faixa'));
  expect(pref!.tipo).toBe('institucional');
  expect(pref!.anuncianteId).not.toBeNull();
  await banco.db.update(anuncios).set({ tipo: 'comercial' }).where(eq(anuncios.id, pref!.id));
  await semear(banco.db);
  const [depois] = await banco.db.select().from(anuncios).where(eq(anuncios.id, pref!.id));
  expect(depois!.tipo).toBe('comercial');
  expect(await banco.db.$count(anunciantes)).toBe(new Set(ANUNCIOS.map((a) => a.anunciante)).size);
});
