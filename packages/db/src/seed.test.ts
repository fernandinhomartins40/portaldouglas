import { afterAll, beforeAll, expect, it } from 'vitest';
import { criarBancoTeste, type BancoTeste } from './teste.js';
import { cidades, editorias } from './schema.js';
import { semear } from './seed.js';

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
});
