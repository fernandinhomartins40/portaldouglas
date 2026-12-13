#!/usr/bin/env bash
# =============================================================================
# Portal Douglas: rollback na VPS por SHA de commit (como root).
#
#   bash /root/portaldouglas/deploy/rollback.sh <sha-de-40-caracteres>
#   bash /root/portaldouglas/deploy/rollback.sh --listar     (últimos deploys OK)
#
# Procura no histórico do deploy.sh (/root/portaldouglas/estado/historico.log)
# as imagens por digest que estavam no ar naquele commit e chama o deploy.sh
# com elas e SKIP_MIGRATIONS=1 (sem backup e sem migração: o banco fica no
# schema mais novo, e as migrações são aditivas).
#
# As imagens da versão atual e da anterior ficam na VPS; mais antigas são
# baixadas do GHCR, o que pede login: prefira o workflow "Deploy" com
# acao=rollback (ele faz o login e acha a imagem pela tag sha-<commit>).
# =============================================================================
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HISTORICO=/root/portaldouglas/estado/historico.log

fail() { printf '[rollback] ERRO: %s\n' "$*" >&2; exit 1; }

[[ -f "$HISTORICO" ]] || fail "não achei $HISTORICO (nenhum deploy feito nesta VPS?)"

if [[ "${1:-}" == --listar ]]; then
  grep ' OK commit=' "$HISTORICO" | tail -n 15 | awk '{print $1, $3}'
  exit 0
fi

SHA="${1:-}"
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || fail "informe o SHA completo do commit (40 caracteres; veja --listar)"

# Aceita o próprio commit ou um rollback anterior para ele.
linha="$(grep -E " OK commit=(rollback-)?$SHA " "$HISTORICO" | tail -n 1 || true)"
[[ -n "$linha" ]] || fail "o commit $SHA não tem deploy OK no histórico; use o workflow (acao=rollback)"

campo() { sed -n "s/.* $1=\([^ ]*\).*/\1/p" <<<"$linha"; }
api="$(campo api)"; worker="$(campo worker)"; portal="$(campo portal)"

printf '[rollback] voltando para %s\n  api:    %s\n  worker: %s\n  portal: %s\n' "$SHA" "$api" "$worker" "$portal"
# O deploy.sh valida os digests, troca uma réplica por vez e volta sozinho se falhar.
PD_API_IMAGE="$api" PD_WORKER_IMAGE="$worker" PD_PORTAL_IMAGE="$portal" \
  SKIP_MIGRATIONS=1 DEPLOY_COMMIT="rollback-$SHA" exec bash "$DIR/deploy.sh"
