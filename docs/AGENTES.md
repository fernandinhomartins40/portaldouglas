# Portal Douglas — divisão do trabalho em agentes

Base: o esboço em [design/](design/) (abrir os `.dc.html` como referência visual).
Padrões Fuse: repositório `fuse-engineering-standard` (GitHub) e o `C:\FuseDev\fuseaprova` como projeto de referência (monorepo, API, deploy, Capacitor).

## Regras para todos os agentes

1. **Cada agente só escreve nas pastas que são dele** (tabela abaixo). Arquivos da raiz (`package.json`, `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, `.gitignore`) são do A1. Quem precisar mudar a raiz escreve o pedido no relatório final.
2. Trabalho em worktree próprio, commits na branch do agente. **Sem push, sem deploy, sem DNS, sem mexer na VPS.**
3. Nenhum segredo no repositório: só `.env.example` com nomes de variáveis.
4. TypeScript estrito, Node 22, pnpm 10. Testes com Vitest. Lógica nova não trivial sai com teste.
5. Textos da interface em português do Brasil, com frases em caixa normal (sem CAIXA ALTA), escritas do ponto de vista do leitor.
6. Relatório final: o que foi feito, como rodar, testes e resultado, pedidos para a raiz, o que ficou de fora.

## Identidade visual (tokens)

| Token | Valor | Uso |
|---|---|---|
| `azul` | `#0D45C9` | Cabeçalho, botões principais, links de ação |
| `azul-escuro` | `#0A3399` | Barra superior |
| `azul-ativo` | `#2B5FDB` | Item ativo nos menus laterais |
| `vermelho-plantao` | `#C4001A` | **Só** Plantão, urgência, contadores |
| `texto` | `#1B1E23` | Texto principal |
| `texto-2` | `#545B66` | Texto secundário |
| `fundo` | `#EEF0F3` | Fundo da página |
| `linha` | `#D5D9DF` | Bordas |
| `publi-fundo` / `publi-texto` | `#FFF3D6` / `#7A4B00` | Tudo que é publicidade, sempre marcado |

Fontes: **Archivo** para interface e títulos (títulos em itálico, peso 850, largura 108%) e **Literata** para o texto das matérias. Logo: `docs/design/logo-portal-douglas.png`.

## Arquitetura

```
apps/api        Fastify + Zod + Drizzle (porta 3000)
apps/worker     BullMQ: importação do Blogger, push, contagem de anúncios
apps/portal     Next.js (App Router, SSR/ISR): o site público (porta 3001)
apps/painel     React + Vite + React Query: redação, assessorias, anunciante, admin (onda 2)
apps/mobile     Capacitor sobre o build "app" do painel/leitor (onda 2)
packages/db     Schema Drizzle + migrações (Postgres 16)
packages/shared Contratos Zod entre API e clientes
packages/blogger Leitura do feed do Blogger e conversão para o nosso modelo
packages/tokens Tokens de design (TS → CSS vars)
deploy/ .github/ infra/   Docker, CI/CD, nginx
```

Escopo npm: `@pd/*`. URL das matérias igual ao Blogger: `/AAAA/MM/slug.html`.

### Contrato público (A1 implementa na API, A3 consome)

- `GET /api/public/home?cidade=<slug>` → `{ plantao: Materia|null, manchete: Materia, destaques: Materia[], linhaDoDia: MateriaResumo[], porCidade: {cidade, materias: MateriaResumo[]}[], falecimentos: FalecimentoResumo[] }`
- `GET /api/public/materias/:ano/:mes/:slug` → `Materia`
- `GET /api/public/materias?cidade=&editoria=&tag=&cursor=` → `{ itens: MateriaResumo[], proximo: string|null }`
- `GET /api/public/cidades`, `GET /api/public/editorias`
- `MateriaResumo = { id, url, titulo, resumo, capaUrl|null, cidade:{slug,nome}|null, editoria:{slug,nome}, plantao, patrocinada, publicadaEm }`
- `Materia = MateriaResumo & { corpoHtml, tags: string[], autor:{nome}, atualizadaEm, origem: 'blogger'|'redacao'|'assessoria'|'leitor' }`

## Ondas e agentes

### Onda 1 (lançada em 13/12/2026)

| Agente | Dono de | Entrega |
|---|---|---|
| **A1 Fundação** | raiz, `packages/db`, `packages/shared`, `apps/api`, `apps/worker`, `docker-compose.dev.yml` | Monorepo pnpm/Turborepo; schema inicial (cidades, editorias, matérias, mídias, usuários, sessões, papéis); contrato público acima com testes contra Postgres real; auth por sessão opaca em cookie httpOnly (padrão Fuse); seed de cidades e editorias; worker com fila vazia pronta |
| **A2 Importador Blogger** | `packages/blogger` | Lê o feed público com paginação (19 mil posts), normaliza título (tira emoji e CAIXA ALTA), mapeia os 285 marcadores para ~12 editorias + cidade + tags, gera slug/URL igual ao Blogger, extrai capa e imagens; modo incremental (só os novos); testes com a amostra `docs/design/amostra-feed-blogger.json` |
| **A3 Site público** | `apps/portal`, `packages/tokens` | Next.js com as telas do esboço: home (Linha do dia, filtro de cidade, Plantão, por cidade, falecimentos, ofertas, espaços de publicidade), matéria, lista por editoria/cidade; responsivo do celular ao computador; SEO (sitemap de notícias, `NewsArticle`, Open Graph); camada de dados com implementação de exemplo e implementação HTTP do contrato |
| **A4 DevOps** | `deploy/`, `.github/`, `infra/` | Dockerfiles multi-stage (api, worker, portal), compose de produção, workflow no modelo do fuseaprova/fusai (testes com Postgres/Redis reais, imagem por digest no GHCR, backup antes de migrar, rollback por SHA), nginx para portaldouglas.com; VPS e segredos como variáveis, nada executado |

### Onda 2 (lançada em 14/12/2026)

O que já existe na `main`: API pública, login por sessão (`apps/api/src/rotas/auth.ts`, papéis em `packages/shared/src/papeis.ts`), importador e espelho do Blogger (worker, a cada 3 min), portal no ar, tabela `anuncios` com 22 anúncios e o componente `Publicidade` do portal. Produção: https://portaldouglas.com.

Regras extras desta onda:
- **Migrações:** quem mexe em `packages/db/src/schema.ts` gera a migração para testar (`pnpm db:generate`), mas eu consolido todas numa só ao juntar. Mexa só nas tabelas e colunas da sua área e diga no relatório o que mudou.
- **Rotas novas:** cada agente cria o próprio arquivo em `apps/api/src/rotas/` e registra em `apps/api/src/app.ts` com uma linha (conflito pequeno, eu resolvo).
- **Segredos:** nada de chave real. Variáveis novas no `.env.example` e um falso nos testes.
- Banco de testes: Postgres em `localhost:5442` e Redis em `localhost:6392` (já no ar, `docker-compose.dev.yml`).

| Agente | Dono de | Entrega |
|---|---|---|
| **A5 Painel da redação** | `apps/painel` (novo, exceto `src/paginas/anuncios/`), `apps/api/src/rotas/redacao*.ts`, login em duas etapas em `rotas/auth.ts`, colunas de falecimento no schema | Painel React + Vite + React Query + react-router, servido em `/painel/` (`base: '/painel/'`). Login (com código TOTP para admin e editor), lista de matérias com busca e filtros, editor (título, resumo, corpo rico, capa, cidade, editoria, tags, plantão, patrocinada, agendar), publicar/despublicar, falecimento estruturado (nome, idade, cidade, velório, sepultamento, foto). Usuário admin criado por comando (`pnpm --filter @pd/api criar-admin`). Botão "Montar com IA" chamando o contrato do A6. |
| **A6 IA da redação** | `packages/ia` (novo), `apps/api/src/rotas/ia.ts`, `apps/portal/src/components/OuvirMateria.tsx` | Cliente do gateway **fusai** (`C:\FuseDev\fusai`, DeepSeek): montar matéria a partir do texto solto, tirar telefone/CPF/placa, sugerir cidade, editoria e tags; transcrever áudio (ditado); áudio da matéria ("Ouvir a matéria") gerado e guardado em `/midia/audio/`. |
| **A8 Anúncios completos** | `apps/api/src/rotas/anuncios*.ts`, `apps/painel/src/paginas/anuncios/`, tabelas de anúncio/contagem/pagamento, `apps/portal/src/components/Moldura.tsx` (só `Publicidade`/`Banner`) | Cadastro de anúncios e anunciantes (imagem, link/WhatsApp, posição, cidades, editorias, período, ativo), segmentação no portal, contagem de visualizações e cliques (rota leve + agregação no worker), relatório PDF por anunciante, cobrança por Pix pelo Asaas (copiar o padrão de `C:\FuseDev\fuseaprova\apps\api\src\integracoes\asaas.ts`, webhook idempotente), bloqueio de publicidade institucional no período eleitoral. |
| **A14 Mídia e espelho** | `apps/worker`, `packages/blogger` | Copiar capas e imagens do Google para `/midia/` da VPS (job em segundo plano, sem travar o espelho) e trocar as URLs; tirar do ar (sem apagar) a matéria que sumiu do Blogger; deixar a importação continuar a funcionar se a cópia falhar. |

Contratos entre eles:
- **Painel (A5):** `src/api.ts` exporta `api<T>(caminho: string, init?: RequestInit): Promise<T>` (manda cookie e `x-pd-csrf: 1`, lança erro no formato único). O roteador monta `/anuncios/*` com `import('./paginas/anuncios')` (export default de um componente). Menu lateral com o item "Anúncios".
- **IA (A6):** `POST /api/redacao/ia/montar` (papel editor ou admin) recebe `{ texto: string }` e devolve `{ titulo, resumo, corpoHtml, cidadeSlug: string|null, editoriaSlug, tags: string[], avisos: string[] }`; `POST /api/redacao/ia/transcrever` recebe áudio (multipart) e devolve `{ texto }`. Sem gateway configurado: 503 com mensagem clara.
- **Mídia (A14):** URLs copiadas ficam como `/midia/aaaa/mm/<hash>.<ext>` (servidas pelo nginx do host).

Depois: **A7 Assessorias** e **A9 App** (dependem do painel e das respostas sobre loja e repasse).

### Onda 3

| Agente | Entrega |
|---|---|
| A10 WhatsApp | Portar o motor do ZapFuse (`zapfuselink/motor`) como pacote; envio aos grupos com ritmo; receber envios de assessorias |
| A11 Estúdio | Claude/Codex em container isolado; arte do feed, story e vídeo narrado |
| A12 Ponte Blogger | Faixa e redirecionamento no modelo do Blogger; publicar resumo no Blogger pela API |
| A13 Interação | Comentários com login por celular, enquetes, sorteios, mural de condolências |
