# Portal Douglas

Portal de notícias de Palmital-PR e região. Plano em [docs/PLANO.md](docs/PLANO.md), divisão do trabalho e contrato público em [docs/AGENTES.md](docs/AGENTES.md).

Monorepo pnpm 10 + Turborepo, Node 22+.

| Pasta | O que é |
|---|---|
| `apps/api` | Fastify + Zod + Drizzle (porta 3000): contrato público e login |
| `apps/worker` | BullMQ: fila `importar-blogger` (processador vem de `@pd/blogger`) |
| `packages/db` | Schema Drizzle, migrações (`drizzle/`), seed de cidades e editorias |
| `packages/shared` | Schemas Zod do contrato, papéis/permissões e formato único de erro |

## Como rodar

```sh
pnpm install
cp .env.example .env
pnpm infra:dev        # Postgres 16 (porta 5442) e Redis 7 (porta 6392) no Docker
pnpm db:migrate
pnpm db:seed          # idempotente
pnpm dev              # API em http://localhost:3000/api/saude
```

Primeiro usuário (a senha vem do ambiente):

```sh
SENHA='uma-senha-forte' pnpm --filter @pd/api criar-usuario douglas@exemplo.com "Douglas Souza" dono
```

## Verificar

```sh
pnpm lint && pnpm typecheck && pnpm test   # os testes precisam do `pnpm infra:dev` no ar
```

Os testes da API e do banco criam um banco novo por arquivo no Postgres de `TESTE_DATABASE_URL`; os do worker usam o Redis de `TESTE_REDIS_URL`.

Mudou o schema (`packages/db/src/schema.ts`)? Rode `pnpm db:generate` e suba a migração junto.

## Regras da API

- Erro sempre `{ erro, codigo, campos? }`, com mensagem pronta para a tela.
- Sessão opaca em cookie `pd_sessao` (httpOnly, SameSite=Strict); o banco guarda só o SHA-256.
- Toda mutação manda o cabeçalho `x-pd-csrf: 1`.
- Limite por IP em toda a API (`LIMITE_POR_MINUTO`) e 10 tentativas de login a cada 15 min.
