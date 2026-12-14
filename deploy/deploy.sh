#!/usr/bin/env bash
# =============================================================================
# Portal Douglas: deploy na VPS (roda em /root/portaldouglas/deploy, como root)
# Modelo: fuseaprova deploy/deploy.sh + fusai (pré-teste e troca das réplicas).
#
# Chamado pelo workflow .github/workflows/deploy.yml (e pelo rollback.sh).
# Idempotente: rodar de novo com as mesmas imagens só confere a saúde.
#
# Entrada (variáveis de ambiente):
#   PD_API_IMAGE     ghcr.io/<dono>/portaldouglas-api@sha256:...
#   PD_WORKER_IMAGE  ghcr.io/<dono>/portaldouglas-worker@sha256:...
#   PD_PORTAL_IMAGE  ghcr.io/<dono>/portaldouglas-portal@sha256:...
#       (sem elas, usa as que já estão no .env: reimplanta a versão atual)
#   SKIP_MIGRATIONS=1   sem backup e sem migração (rollback)
#   GHCR_LOGIN_STDIN=1  lê o token do GHCR da 1ª linha da entrada padrão
#   GHCR_USUARIO        usuário do login no GHCR (padrão: github-actions)
#   DEPLOY_COMMIT       SHA do commit (vai para o histórico; o rollback.sh usa)
#
# Passos:
#   1. trava (um deploy por vez) e confere as referências por digest;
#   2. login no GHCR num DOCKER_CONFIG temporário (logout no trap);
#   3. pull das imagens novas;
#   4. cria/completa o .env (gera segredos que faltam, mantém os existentes);
#   5. sobe postgres e redis, faz backup (pg_dump), migra e roda o seed
#      (idempotente) com a imagem NOVA;
#   6. pré-teste: api e portal novos sobem em containers à parte e precisam
#      responder, enquanto a versão atual segue no ar;
#   7. troca a api (uma réplica por vez, quando houver duas; SERVICOS_API) e
#      depois worker, portal e backup;
#   8. saúde pelas portas locais; se falhar, volta sozinho às imagens anteriores;
#   9. grava as imagens no .env e no histórico e limpa imagens antigas SÓ deste projeto.
#
# Migrações não são desfeitas na volta automática: precisam ser compatíveis
# com a versão anterior (expandir -> migrar -> contrair).
# Nunca mexe em containers, redes, volumes ou imagens de outros projetos.
# =============================================================================
set -euo pipefail
umask 077

export TZ=America/Sao_Paulo
RAIZ=/root/portaldouglas
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="$DIR/.env"
MODELO="$DIR/env.modelo"
ESTADO="$RAIZ/estado"
BACKUPS="$RAIZ/backups"
MIDIA=/srv/portaldouglas/midia
UID_NODE=1000      # usuário node das imagens da api, worker e portal
UID_POSTGRES=999   # usuário postgres da imagem postgres:16-bookworm (serviço backup)
TEMPO_SAUDE="${TEMPO_SAUDE:-180}"
# Réplicas da api, trocadas nesta ordem. Só "api" enquanto o rate limit da API
# estiver em memória; com ele no Redis: "api2 api" (veja docker-compose.yml).
SERVICOS_API="api"
MANTER_PRE_DEPLOY="${MANTER_PRE_DEPLOY:-10}"

log()   { printf '[deploy %s] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*"; }
aviso() { printf '[deploy %s] AVISO: %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*" >&2; }
fail()  { printf '[deploy %s] ERRO: %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*" >&2; exit 1; }

compose() { docker compose --project-directory "$DIR" -f "$DIR/docker-compose.yml" "$@"; }

[[ "$(id -u)" == 0 ]] || fail "rode como root"
command -v docker >/dev/null || fail "docker não encontrado (rode o setup-host.sh)"
docker compose version >/dev/null 2>&1 || fail "o plugin 'docker compose' (v2) não está instalado"
command -v curl >/dev/null || fail "curl não encontrado"
[[ -f "$DIR/docker-compose.yml" ]] || fail "não achei $DIR/docker-compose.yml"

# ---------------------------------------------------------------------------
# .env: leitura e escrita sem `source` (valores podem ter $, aspas e espaços)
# ---------------------------------------------------------------------------
ler_env() {
  local chave="$1" linha
  [[ -f "$ENV_FILE" ]] || return 0
  linha="$(grep -E "^${chave}=" "$ENV_FILE" | tail -n 1 || true)"
  linha="${linha#*=}"
  if [[ ${#linha} -ge 2 && ( ( "${linha:0:1}" == "'" && "${linha: -1}" == "'" ) || ( "${linha:0:1}" == '"' && "${linha: -1}" == '"' ) ) ]]; then
    linha="${linha:1:${#linha}-2}"
  fi
  printf '%s' "$linha"
}

# Só com valores gerados aqui (hex, digests): sem $ nem \.
definir_env() {
  local chave="$1" valor="$2" tmp
  tmp="$(mktemp "$DIR/.env.tmp.XXXXXX")"
  if grep -qE "^${chave}=" "$ENV_FILE"; then
    awk -v k="$chave" -v v="$valor" 'index($0, k "=") == 1 { print k "=" v; next } { print }' "$ENV_FILE" > "$tmp"
  else
    cat "$ENV_FILE" > "$tmp"
    printf '%s=%s\n' "$chave" "$valor" >> "$tmp"
  fi
  chmod 600 "$tmp"
  mv -f "$tmp" "$ENV_FILE"
}

completar_env() {
  if [[ -z "$(ler_env "$1")" ]]; then
    definir_env "$1" "$2"
    GERADOS+=("$1")
  fi
}

digest_valido() {
  [[ "$1" =~ ^ghcr\.io/[a-z0-9._-]+/portaldouglas-(api|worker|portal)@sha256:[0-9a-f]{64}$ ]]
}

# ---------------------------------------------------------------------------
# 1. Trava e referências
# ---------------------------------------------------------------------------
mkdir -p "$ESTADO"
chmod 700 "$RAIZ" "$ESTADO" 2>/dev/null || true
exec 9>"$ESTADO/deploy.lock"
flock -w 600 9 || fail "outro deploy do Portal Douglas está em andamento há mais de 10 min"

ANT_API="$(ler_env PD_API_IMAGE)"
ANT_WORKER="$(ler_env PD_WORKER_IMAGE)"
ANT_PORTAL="$(ler_env PD_PORTAL_IMAGE)"
NOVA_API="${PD_API_IMAGE:-$ANT_API}"
NOVA_WORKER="${PD_WORKER_IMAGE:-$ANT_WORKER}"
NOVA_PORTAL="${PD_PORTAL_IMAGE:-$ANT_PORTAL}"

for ref in "$NOVA_API" "$NOVA_WORKER" "$NOVA_PORTAL"; do
  [[ -n "$ref" ]] || fail "imagem não informada (defina PD_API_IMAGE, PD_WORKER_IMAGE e PD_PORTAL_IMAGE)"
  digest_valido "$ref" || fail "imagem fora do padrão por digest (repo@sha256:...): $ref"
done
[[ "$NOVA_API" == *portaldouglas-api@* && "$NOVA_WORKER" == *portaldouglas-worker@* && "$NOVA_PORTAL" == *portaldouglas-portal@* ]] \
  || fail "as imagens estão trocadas entre api, worker e portal"

TEM_ANTERIOR=0
if digest_valido "$ANT_API" && digest_valido "$ANT_WORKER" && digest_valido "$ANT_PORTAL"; then
  TEM_ANTERIOR=1
fi

log "commit: ${DEPLOY_COMMIT:-(manual)}"
log "api:    $NOVA_API"
log "worker: $NOVA_WORKER"
log "portal: $NOVA_PORTAL"
[[ "${SKIP_MIGRATIONS:-0}" == 1 ]] && log "SKIP_MIGRATIONS=1: sem backup e sem migração (rollback)"

# ---------------------------------------------------------------------------
# 2. Login no GHCR (token pela entrada padrão; nunca em argumento nem em log)
# ---------------------------------------------------------------------------
DOCKER_CONFIG_TMP=""
limpar() {
  docker rm -f portaldouglas-api-preteste portaldouglas-portal-preteste >/dev/null 2>&1 || true
  if [[ -n "$DOCKER_CONFIG_TMP" ]]; then
    docker logout ghcr.io >/dev/null 2>&1 || true
    rm -rf -- "$DOCKER_CONFIG_TMP"
  fi
  rm -f -- "$DIR"/.env.tmp.* 2>/dev/null || true
}
trap limpar EXIT

if [[ "${GHCR_LOGIN_STDIN:-0}" == 1 ]]; then
  IFS= read -r GHCR_TOKEN || true
  [[ -n "${GHCR_TOKEN:-}" ]] || fail "GHCR_LOGIN_STDIN=1, mas nenhum token chegou pela entrada padrão"
  DOCKER_CONFIG_TMP="$(mktemp -d)"
  [[ -d "$HOME/.docker/cli-plugins" ]] && ln -s "$HOME/.docker/cli-plugins" "$DOCKER_CONFIG_TMP/cli-plugins"
  export DOCKER_CONFIG="$DOCKER_CONFIG_TMP"
  printf '%s' "$GHCR_TOKEN" | docker login ghcr.io -u "${GHCR_USUARIO:-github-actions}" --password-stdin >/dev/null \
    || fail "login no ghcr.io falhou (o token precisa de packages: read)"
  unset GHCR_TOKEN
  log "login no ghcr.io ok (config temporária)"
fi

# ---------------------------------------------------------------------------
# 3. Pull (o site atual segue no ar)
# ---------------------------------------------------------------------------
PRAZO_PULL="${PRAZO_PULL:-600}"
log "baixando as imagens ..."
for ref in "$NOVA_API" "$NOVA_WORKER" "$NOVA_PORTAL"; do
  # Por digest a imagem é imutável: se já está na VPS, não precisa do GHCR.
  docker image inspect "$ref" >/dev/null 2>&1 && continue
  codigo=0
  timeout "$PRAZO_PULL" docker pull --quiet "$ref" >/dev/null || codigo=$?
  [[ "$codigo" -eq 124 ]] && fail "o download de $ref passou de ${PRAZO_PULL}s. O que já baixou fica em cache; rode o deploy de novo."
  [[ "$codigo" -eq 0 ]] || fail "não consegui baixar $ref (sem login no ghcr.io? rode pelo workflow)"
done

# ---------------------------------------------------------------------------
# 4. .env: cria no primeiro deploy e completa o que faltar
# ---------------------------------------------------------------------------
GERADOS=()
if [[ ! -f "$ENV_FILE" ]]; then
  [[ -f "$MODELO" ]] || fail "não achei $MODELO"
  # .env sumiu mas o banco já existe? Uma senha nova não abriria o banco.
  docker volume inspect portaldouglas-pgdata >/dev/null 2>&1 \
    && fail "o volume portaldouglas-pgdata já existe, mas $ENV_FILE não. Restaure o .env antigo antes de continuar."
  install -m 600 "$MODELO" "$ENV_FILE"
  log "criei $ENV_FILE a partir de env.modelo"
fi
chmod 600 "$ENV_FILE"

if [[ -z "$(ler_env POSTGRES_PASSWORD)" ]] && docker volume inspect portaldouglas-pgdata >/dev/null 2>&1; then
  fail "POSTGRES_PASSWORD está vazio no .env, mas o banco já existe. Coloque a senha original no .env."
fi
completar_env POSTGRES_USER pd
completar_env POSTGRES_DB portaldouglas
completar_env POSTGRES_PASSWORD "$(openssl rand -hex 24)"
completar_env DATABASE_URL "postgres://$(ler_env POSTGRES_USER):$(ler_env POSTGRES_PASSWORD)@postgres:5432/$(ler_env POSTGRES_DB)"
completar_env SESSION_SECRET "$(openssl rand -hex 32)"
# Cifra o segredo do login em duas etapas do painel. Trocar invalida os 2FA já ativados.
completar_env CHAVE_TOTP "$(openssl rand -hex 32)"
completar_env ASAAS_WEBHOOK_TOKEN "$(openssl rand -hex 32)"
completar_env SITE_URL https://portaldouglas.com
completar_env PD_PORTA_PORTAL 3900
completar_env PD_PORTA_API 3901
completar_env PD_PORTA_API2 3902
((${#GERADOS[@]})) && log "gerei no .env (valores não exibidos): ${GERADOS[*]}"

# Portas locais: ambiente > .env. Precisam estar livres ou ser deste projeto.
PORTA_PORTAL="${PD_PORTA_PORTAL:-$(ler_env PD_PORTA_PORTAL)}"
PORTA_API="${PD_PORTA_API:-$(ler_env PD_PORTA_API)}"
PORTA_API2="${PD_PORTA_API2:-$(ler_env PD_PORTA_API2)}"
for p in "$PORTA_PORTAL" "$PORTA_API" "$PORTA_API2"; do
  [[ "$p" =~ ^[0-9]{4,5}$ ]] || fail "porta local inválida: $p"
  if ss -ltnH "sport = :$p" 2>/dev/null | grep . >/dev/null; then
    dono="$(docker ps --filter "publish=$p" --format '{{.Label "com.docker.compose.project"}}' | head -n 1)"
    [[ "$dono" == portaldouglas ]] || fail "a porta 127.0.0.1:$p já está em uso por ${dono:-um processo fora do Docker}. Troque PD_PORTA_* no .env e rode o setup-host.sh."
  fi
done
export PD_PORTA_PORTAL="$PORTA_PORTAL" PD_PORTA_API="$PORTA_API" PD_PORTA_API2="$PORTA_API2"

# Diretórios do host: mídias (usuário node) e backups diários (usuário postgres).
mkdir -p "$(dirname "$MIDIA")"
install -d -m 755 -o "$UID_NODE" -g "$UID_NODE" "$MIDIA"
install -d -m 700 "$BACKUPS" "$BACKUPS/pre-deploy"
install -d -m 700 -o "$UID_POSTGRES" -g "$UID_POSTGRES" "$BACKUPS/diario"

# Daqui em diante o compose usa as imagens escolhidas (o ambiente vence o .env).
usar_imagens() { export PD_API_IMAGE="$1" PD_WORKER_IMAGE="$2" PD_PORTAL_IMAGE="$3"; }
usar_imagens "$NOVA_API" "$NOVA_WORKER" "$NOVA_PORTAL"

# ---------------------------------------------------------------------------
# 5. Postgres, Redis, backup e migração
# ---------------------------------------------------------------------------
log "subindo postgres e redis ..."
compose up -d --wait --wait-timeout 120 postgres redis || fail "postgres/redis não ficaram saudáveis (docker compose logs postgres redis)"

if [[ "${SKIP_MIGRATIONS:-0}" != 1 ]]; then
  tabelas="$(compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "select count(*) from pg_stat_user_tables"' | tr -d '[:space:]')"
  if [[ "${tabelas:-0}" -gt 0 ]]; then
    arquivo="$BACKUPS/pre-deploy/pd_$(date '+%Y-%m-%d_%H%M%S').dump"
    log "backup antes da migração -> $arquivo"
    compose exec -T postgres sh -c 'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$arquivo.parcial" \
      || fail "o backup falhou; nada foi migrado nem trocado"
    [[ -s "$arquivo.parcial" ]] || fail "o backup saiu vazio; nada foi migrado nem trocado"
    mv -f "$arquivo.parcial" "$arquivo"
    ls -1t "$BACKUPS"/pre-deploy/pd_*.dump | tail -n +"$((MANTER_PRE_DEPLOY + 1))" | xargs -r rm -f
  else
    log "banco vazio (primeiro deploy): sem backup"
  fi

  log "aplicando migrações com a imagem nova ..."
  compose run --rm --no-deps -T migrate \
    || fail "a migração falhou. A versão atual continua no ar. Se o banco ficou inconsistente, restaure $BACKUPS/pre-deploy (veja deploy/README.md)."
  log "seed (idempotente: cidades e editorias) ..."
  compose run --rm --no-deps -T migrate pnpm --filter @pd/db run seed \
    || fail "o seed falhou. A versão atual continua no ar."
fi

# ---------------------------------------------------------------------------
# 6. Pré-teste: api e portal novos em containers à parte (sem porta publicada)
# ---------------------------------------------------------------------------
rodando()  { [[ "$(docker inspect -f '{{.State.Running}}' "$1" 2>/dev/null)" == true ]]; }
saudavel() { [[ "$(docker inspect -f '{{.State.Health.Status}}' "$1" 2>/dev/null)" == healthy ]]; }
responde() { # container porta caminho
  docker exec "$1" node -e "fetch('http://127.0.0.1:$2$3',{signal:AbortSignal.timeout(5000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null
}

pre_teste() {
  local ok=1
  docker rm -f portaldouglas-api-preteste portaldouglas-portal-preteste >/dev/null 2>&1 || true
  compose run -d --no-deps --name portaldouglas-api-preteste api >/dev/null || return 1
  compose run -d --no-deps --name portaldouglas-portal-preteste portal >/dev/null || return 1
  for _ in $(seq 1 40); do
    if responde portaldouglas-api-preteste 3000 /api/saude && responde portaldouglas-portal-preteste 3001 /robots.txt; then
      ok=0; break
    fi
    rodando portaldouglas-api-preteste && rodando portaldouglas-portal-preteste || break
    sleep 3
  done
  if [[ "$ok" != 0 ]]; then
    docker logs --tail 60 portaldouglas-api-preteste >&2 || true
    docker logs --tail 30 portaldouglas-portal-preteste >&2 || true
  fi
  docker rm -f portaldouglas-api-preteste portaldouglas-portal-preteste >/dev/null 2>&1 || true
  return "$ok"
}

log "pré-teste das imagens novas (a versão atual continua no ar) ..."
pre_teste || fail "a versão nova não ficou pronta no pré-teste. Nada foi trocado."

# ---------------------------------------------------------------------------
# 7. Troca gradual
# ---------------------------------------------------------------------------
# Com duas réplicas (api2 primeiro), enquanto uma reinicia o nginx do host manda
# o tráfego para a outra. Com uma só, a troca tem alguns segundos sem API; o
# cache "stale" do nginx segura as páginas e o /api/public nesse intervalo.
trocar_api() {
  local svc ctr
  for svc in $SERVICOS_API; do
    ctr=portaldouglas-api; [[ "$svc" == api2 ]] && ctr=portaldouglas-api-2
    compose up -d --no-deps "$svc" || return 1
    for _ in $(seq 1 40); do
      saudavel "$ctr" && break
      rodando "$ctr" || return 1
      sleep 3
    done
    saudavel "$ctr" || return 1
  done
}

subir() {
  trocar_api || return 1
  compose up -d --no-deps --remove-orphans worker portal backup
}

esperar_saude() {
  local limite=$((SECONDS + TEMPO_SAUDE)) codigo
  while (( SECONDS < limite )); do
    codigo="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "http://127.0.0.1:$PORTA_PORTAL/" || true)"
    if curl -fsS --max-time 5 -o /dev/null "http://127.0.0.1:$PORTA_API/api/saude" \
       && { [[ "$SERVICOS_API" != *api2* ]] || curl -fsS --max-time 5 -o /dev/null "http://127.0.0.1:$PORTA_API2/api/saude"; } \
       && curl -fsS --max-time 5 -o /dev/null "http://127.0.0.1:$PORTA_PORTAL/robots.txt" \
       && [[ "$codigo" =~ ^[234] ]] \
       && rodando portaldouglas-worker; then
      return 0
    fi
    sleep 3
  done
  return 1
}

log "trocando $SERVICOS_API, worker, portal e backup ..."
if subir && esperar_saude; then
  SAUDE=ok
else
  SAUDE=falhou
fi

historico() {
  printf '%s %s commit=%s api=%s worker=%s portal=%s\n' "$(date '+%Y-%m-%dT%H:%M:%S%z')" "$1" \
    "${DEPLOY_COMMIT:-manual}" "$NOVA_API" "$NOVA_WORKER" "$NOVA_PORTAL" >> "$ESTADO/historico.log"
}

if [[ "$SAUDE" != ok ]]; then
  aviso "a versão nova não ficou saudável em ${TEMPO_SAUDE}s"
  compose ps || true
  compose logs --tail=80 $SERVICOS_API worker portal || true
  if (( TEM_ANTERIOR )) && [[ "$ANT_API|$ANT_WORKER|$ANT_PORTAL" != "$NOVA_API|$NOVA_WORKER|$NOVA_PORTAL" ]]; then
    aviso "VOLTANDO para as imagens anteriores ..."
    usar_imagens "$ANT_API" "$ANT_WORKER" "$ANT_PORTAL"
    if subir && esperar_saude; then
      aviso "voltei para a versão anterior, que está saudável. O deploy FALHOU."
    else
      aviso "a versão anterior também não ficou saudável. Veja: cd $DIR && docker compose logs"
    fi
    aviso "migrações já aplicadas NÃO são desfeitas (o backup de antes está em $BACKUPS/pre-deploy)."
  fi
  historico FALHOU
  exit 1
fi

# ---------------------------------------------------------------------------
# 9. Grava a versão atual e limpa imagens antigas deste projeto
# ---------------------------------------------------------------------------
definir_env PD_API_IMAGE "$NOVA_API"
definir_env PD_WORKER_IMAGE "$NOVA_WORKER"
definir_env PD_PORTAL_IMAGE "$NOVA_PORTAL"
historico OK

# Mantém a versão atual e a anterior (rollback rápido sem pull).
manter=" $NOVA_API $NOVA_WORKER $NOVA_PORTAL $ANT_API $ANT_WORKER $ANT_PORTAL "
removidas=0
while IFS='|' read -r repo dig; do
  [[ "$repo" =~ ^ghcr\.io/[a-z0-9._-]+/portaldouglas-(api|worker|portal)$ && "$dig" == sha256:* ]] || continue
  [[ "$manter" == *" $repo@$dig "* ]] && continue
  docker image rm "$repo@$dig" >/dev/null 2>&1 && removidas=$((removidas + 1))
done < <(docker image ls --digests --format '{{.Repository}}|{{.Digest}}')
docker image prune -f --filter "label=br.com.portaldouglas.projeto=portaldouglas" >/dev/null 2>&1 || true
log "imagens antigas removidas: $removidas"

compose ps
log "deploy OK: portal 127.0.0.1:$PORTA_PORTAL, api 127.0.0.1:$PORTA_API (público: https://portaldouglas.com)"
