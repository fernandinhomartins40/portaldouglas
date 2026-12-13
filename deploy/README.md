# Deploy do Portal Douglas

Produção em uma VPS Hostinger (Ubuntu 22.04) compartilhada com outras aplicações Fuse, no domínio **portaldouglas.com**. Mesmo fluxo do fuseaprova/fusai: imagens montadas no GitHub Actions, publicadas no GHCR e usadas na VPS **por digest**. Nada é compilado na VPS.

## Arquivos

| Arquivo | O que é |
|---|---|
| `.github/workflows/ci.yml` | PRs: migrações imutáveis, lint, tipos e testes com Postgres 16 e Redis 7 reais. Também é chamado pelo deploy |
| `.github/workflows/deploy.yml` | push na main: CI → build api, worker e portal em paralelo (GHCR) + nginx do host → deploy → verificação pública. Manual: `acao=rollback` |
| `.github/actions/preparar-ssh/` | SSH por chave, com a chave de host fixada |
| `.github/vps_known_hosts` | chave de host ed25519 da VPS (conferida com `VPS_HOST_FINGERPRINT`) |
| `deploy/docker/node.Dockerfile` | imagem da api e do worker (`--build-arg APP=api\|worker`) |
| `deploy/docker/portal.Dockerfile` | imagem do portal (Next standalone) |
| `deploy/docker-compose.yml` | stack de produção: postgres, redis, api (2ª réplica pronta, desligada), worker, portal, backup |
| `deploy/deploy.sh` | deploy na VPS: `.env`, backup, migração, pré-teste, troca gradual, saúde e volta automática |
| `deploy/rollback.sh` | rollback na VPS por SHA, a partir do histórico de deploys |
| `deploy/setup-host.sh` | prepara o host: pacotes, Docker, site do nginx e certificado |
| `deploy/backup/backup.sh` | backup diário com teste de restauração (serviço `backup`) |
| `deploy/env.modelo` | modelo do `.env` de produção (sem segredos) |
| `infra/nginx/portaldouglas.com` | site do nginx do host (cache, proxy, cabeçalhos) |
| `infra/nginx/portaldouglas-seguranca.conf` | snippet com os cabeçalhos de segurança |

Na VPS:

```
/root/portaldouglas/deploy/        este pacote + .env (600, gerado na 1ª vez)
/root/portaldouglas/estado/        trava do deploy e historico.log
/root/portaldouglas/backups/       pre-deploy/ (antes de cada migração) e diario/ (03:30)
/srv/portaldouglas/midia/          fotos das matérias (o nginx serve em /midia/)
```

## Portas

Tudo só em `127.0.0.1`. O TLS e as portas 80/443 são do nginx do host.

| Serviço | Porta local | Variável no `.env` |
|---|---|---|
| portal | 3900 | `PD_PORTA_PORTAL` |
| api | 3901 | `PD_PORTA_API` |
| api, 2ª réplica (desligada) | 3902 | `PD_PORTA_API2` |

Já usadas na VPS: 3500 (fusai), 3600/3610 (fuseaprova), 3700, 3710, 3800 e outras. O `deploy.sh` para se a porta estiver ocupada por outro projeto. Para trocar: mude no `.env` da VPS e rode o workflow de novo (o `setup-host.sh` grava as mesmas portas no site do nginx).

## Por que `/api` no mesmo domínio

A API fica em `portaldouglas.com/api/`, e não em `api.portaldouglas.com`:

- o contrato público já é `/api/public/...`;
- a sessão é cookie httpOnly: na mesma origem não há CORS nem cookie de domínio compartilhado;
- um certificado só, e a Cloudflare (se entrar na frente) cacheia `/api/public` pela mesma regra.

## Cache do nginx

| Caminho | Cache |
|---|---|
| páginas do portal (`/`) | 60 s no nginx (stale enquanto atualiza); o navegador sempre revalida |
| `/api/public/` | 30 s |
| `/api/` (o resto) | nenhum (`no-store`) |
| `/_next/static/` | 1 ano, `immutable` |
| `/_next/image` | 7 dias no nginx |
| `/midia/` | 30 dias, direto do disco |

Quem tem o cookie de sessão `pd_sessao` não lê nem grava cache. A chave do cache inclui o cookie `pd_cidade` (filtro de cidade da home).

## Primeiro deploy, passo a passo

### 1. Escolher a VPS e criar a chave de deploy

O plano ainda não decidiu entre srv953800 e srv953808. No seu computador:

```bash
ssh-keygen -t ed25519 -N "" -C "deploy-portaldouglas" -f pd_deploy
```

Coloque o conteúdo de `pd_deploy.pub` no `/root/.ssh/authorized_keys` da VPS (pelo terminal do hPanel). A chave privada `pd_deploy` vai para o GitHub (passo 3) e depois é apagada do seu computador.

### 2. Fixar a chave de host

No terminal do hPanel (console da Hostinger, não por SSH, para não confiar no primeiro contato):

```bash
ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub      # imprime SHA256:...
cat /etc/ssh/ssh_host_ed25519_key.pub                  # ssh-ed25519 AAAA...
```

Em `.github/vps_known_hosts`, troque o comentário pela linha `IP ssh-ed25519 AAAA...` e faça commit.

### 3. Secrets e variáveis no GitHub

Em Settings > Secrets and variables > Actions:

| Tipo | Nome | Valor |
|---|---|---|
| Secret | `VPS_SSH_KEY` | conteúdo de `pd_deploy` (chave privada) |
| Variable | `VPS_HOST` | IP da VPS |
| Variable | `VPS_USER` | `root` |
| Variable | `VPS_HOST_FINGERPRINT` | o `SHA256:...` do passo 2 |
| Variable | `CERTBOT_EMAIL` | e-mail dos avisos do Let's Encrypt |

Em Settings > Actions > General, deixe "Workflow permissions" com permissão de leitura (o workflow pede `packages: write` só no build).

### 4. DNS de portaldouglas.com

No painel de DNS da Hostinger (o domínio está estacionado lá):

| Tipo | Nome | Valor |
|---|---|---|
| A | `@` | IP da VPS |
| CNAME | `www` | `portaldouglas.com` |

Apague os registros A/AAAA do estacionamento. Se a VPS não tiver IPv6 configurado, não crie AAAA. Confira com `dig +short portaldouglas.com`.

Se a Cloudflare entrar na frente depois: primeiro emita o certificado com o DNS apontando direto, depois ligue o proxy com SSL "Full (strict)".

### 5. Rodar

Faça push na main (ou Actions > Deploy > Run workflow, `acao=deploy`). O job "nginx do host e HTTPS" roda o `setup-host.sh`, que instala Docker, nginx e certbot se faltar, instala o site e emite o certificado. Ele só emite para os nomes que já resolvem para a VPS: se o DNS ainda não propagou, rode o workflow de novo depois.

Na 1ª vez o `deploy.sh` cria `/root/portaldouglas/deploy/.env` com senhas geradas por `openssl`. **Guarde uma cópia do `.env` fora da VPS** (gerenciador de senhas): sem ele o banco não abre. Os valores marcados `[dono]` no `env.modelo` são preenchidos à mão quando o recurso entrar no ar:

```bash
nano /root/portaldouglas/deploy/.env
cd /root/portaldouglas/deploy && docker compose up -d --force-recreate api worker
```

### 6. Conferir

```bash
curl -I https://portaldouglas.com              # 200, Strict-Transport-Security, X-Cache
curl -I https://www.portaldouglas.com          # 301 para https://portaldouglas.com/
curl https://portaldouglas.com/api/saude
```

## Como o deploy funciona

1. trava (um deploy por vez) e confere que as imagens vêm por digest;
2. login no GHCR com o token do workflow (pela entrada padrão, numa config temporária);
3. pull das imagens novas;
4. completa o `.env` (só gera o que falta, nunca sobrescreve);
5. sobe postgres e redis, faz `pg_dump` em `backups/pre-deploy/`, roda a migração Drizzle e o seed (idempotente) com a imagem **nova**; se falhar, nada foi trocado;
6. pré-teste: api e portal novos sobem em containers à parte e precisam responder;
7. troca a api e espera ficar saudável; depois worker, portal e backup. Com uma réplica só, a API fica alguns segundos fora durante a troca (o cache "stale" do nginx segura páginas e `/api/public`);
8. confere a saúde pelas portas locais; se falhar, volta sozinho às imagens anteriores;
9. grava as imagens no `.env` e no `historico.log` e apaga imagens antigas só deste projeto (mantém a atual e a anterior).

Migrações não voltam na volta automática nem no rollback: escreva migrações compatíveis com a versão anterior (expandir, migrar, contrair).

## Ligar a 2ª réplica da API

Hoje a API roda com uma réplica: o rate limit dela está em memória, e duas réplicas contariam cada uma à parte. Quando o rate limit estiver no Redis:

1. em `deploy/docker-compose.yml`, descomente o serviço `api2`;
2. em `deploy/deploy.sh`, troque `SERVICOS_API="api"` por `SERVICOS_API="api2 api"`;
3. em `infra/nginx/portaldouglas.com`, descomente o 2º `server` do upstream `pd_api`.

O deploy passa a trocar uma réplica de cada vez, sem tempo fora do ar.

## Operação

```bash
cd /root/portaldouglas/deploy
docker compose ps
docker compose logs -f --tail=100 api worker portal
docker compose exec backup sh /opt/backup/backup.sh agora     # backup fora de hora
tail /root/portaldouglas/backups/diario/backup.log
cat /root/portaldouglas/estado/historico.log
docker compose run --rm migrate pnpm --filter @pd/db run seed  # seed manual
```

Limpar o cache do nginx (depois de corrigir uma matéria publicada errada, por exemplo):

```bash
rm -rf /var/cache/nginx/portaldouglas/* && systemctl reload nginx
```

## Rollback

**Pelo GitHub (preferido):** Actions > Deploy > Run workflow, `acao=rollback`, `commit=<SHA completo>`. Usa as imagens `sha-<commit>` do GHCR, sem testes, sem build e sem migração.

**Na VPS (imagens da versão atual ou da anterior):**

```bash
bash /root/portaldouglas/deploy/rollback.sh --listar
bash /root/portaldouglas/deploy/rollback.sh <SHA de 40 caracteres>
```

Depois do rollback, reverta o commit na main, senão o próximo push volta a publicar o defeito.

### Restaurar o banco

```bash
cd /root/portaldouglas/deploy
docker compose stop api worker portal
ls -t /root/portaldouglas/backups/pre-deploy/ /root/portaldouglas/backups/diario/
docker compose exec -T postgres sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner' \
  < /root/portaldouglas/backups/pre-deploy/<arquivo>.dump
docker compose up -d api worker portal
```

## O que os apps precisam ter

- Raiz (A1): `packageManager` com pnpm 10, `pnpm-lock.yaml`, `turbo.json` com a tarefa `build`, scripts `lint`, `typecheck` e `test`.
- `apps/api` e `apps/worker` (A1): nomes `@pd/api` e `@pd/worker`; `build` gera `dist/index.js`; o worker roda como `node apps/worker/dist/index.js`.
- API (A1): `GET /api/saude` responde 200 quando Postgres e Redis estão ok; lê `DATABASE_URL`, `REDIS_URL`, `HOST`, `PORT`, `COOKIE_SEGURO`, `ORIGEM_APP`; cookie de sessão chamado `pd_sessao`; fotos em `MIDIA_DIR`.
- `packages/db` (A1): script `migrate` (Drizzle) e migrações em `packages/db/drizzle/` (com `meta/_journal.json`).
- `apps/portal` (A3): nome `@pd/portal`; `output: 'standalone'` e `outputFileTracingRoot` na raiz do monorepo; `/robots.txt` sem depender da API; a API é lida de `PORTAL_API_URL` (no servidor) e o endereço público de `SITE_URL`/`NEXT_PUBLIC_SITE_URL`; nada de buscar a API durante o `next build`; se o filtro de cidade for cookie, chamá-lo `pd_cidade`.
