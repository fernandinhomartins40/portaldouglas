import { defineConfig } from 'drizzle-kit';

// `pnpm db:generate` gera as migrações SQL em ./drizzle a partir do schema (não precisa de banco).
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema.ts',
  out: './drizzle',
  strict: true,
});
