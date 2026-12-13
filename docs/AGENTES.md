# Portal Douglas — divisão do trabalho em agentes

Base: [PLANO.md](PLANO.md) e o esboço em [design/](design/) (abrir os `.dc.html` como referência visual; versão viva: https://claude.ai/artifact/XGidkmyGdow37NqyZe3XU2).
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

### Onda 2 (depois de juntar a onda 1)

| Agente | Entrega |
|---|---|
| A5 Painel da redação | `apps/painel`: matérias, fila, falecimentos, comentários; publicar em portal + app |
| A6 IA da redação | Montar matéria com DeepSeek pelo gateway fusai; tirar dados pessoais; ditado por áudio |
| A7 Assessorias | Login por órgão, envio, situação, "o que a redação mudou", bloqueio eleitoral |
| A8 Anúncios e Pix | Formatos, segmentação por cidade, rodízio, contagem, relatório PDF, Pix Asaas |
| A9 App | Capacitor Android/iOS, push por cidade e editoria (FCM/APNs), envio de notícia pela câmera |

### Onda 3

| Agente | Entrega |
|---|---|
| A10 WhatsApp | Portar o motor do ZapFuse (`zapfuselink/motor`) como pacote; envio aos grupos com ritmo; receber envios de assessorias |
| A11 Estúdio | Claude/Codex em container isolado; arte do feed, story e vídeo narrado |
| A12 Ponte Blogger | Faixa e redirecionamento no modelo do Blogger; publicar resumo no Blogger pela API |
| A13 Interação | Comentários com login por celular, enquetes, sorteios, mural de condolências |
