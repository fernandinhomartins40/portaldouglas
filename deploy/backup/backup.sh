#!/bin/sh
# =============================================================================
# Portal Douglas: backup diário do Postgres com teste de restauração.
# Roda no container portaldouglas-backup (imagem postgres:16, usuário postgres).
# Modelo: fusai deploy/backup/backup.sh.
#
#   sh /opt/backup/backup.sh          laço: um backup por dia em BACKUP_HORA (TZ local)
#   sh /opt/backup/backup.sh agora    um backup agora (docker compose exec backup ...)
#
# Cada dump (pg_dump -Fc) é restaurado num Postgres temporário dentro do próprio
# container e o número de tabelas é comparado com o banco de origem. Só um dump
# que passa atualiza /backups/ULTIMO_OK (lido pelo healthcheck) e entra na
# retenção (BACKUP_MANTER, padrão 14). Log em /backups/backup.log.
# Conexão: PGHOST (compose) + POSTGRES_USER/POSTGRES_PASSWORD/POSTGRES_DB (.env).
# =============================================================================
set -eu

DIR="${BACKUP_DIR:-/backups}"
MANTER="${BACKUP_MANTER:-14}"
HORA="${BACKUP_HORA:-03:30}"
LOG="$DIR/backup.log"
export PGUSER="${PGUSER:-${POSTGRES_USER:?}}" PGDATABASE="${PGDATABASE:-${POSTGRES_DB:?}}"
export PGPASSWORD="${PGPASSWORD:-${POSTGRES_PASSWORD:?}}"

log() { echo "$(date '+%Y-%m-%dT%H:%M:%S%z') $*" | tee -a "$LOG"; }

Q_TABELAS="select count(*) from information_schema.tables where table_schema not in ('pg_catalog','information_schema')"

# Restaura o dump num cluster temporário (só socket local) e compara com a origem.
verificar() {
  dump="$1"
  tmp="$(mktemp -d "${TMPDIR:-/tmp}/restore.XXXXXX")"
  initdb -D "$tmp/data" -U pd --auth=trust -E UTF8 >/dev/null
  pg_ctl -D "$tmp/data" -s -w -l "$tmp/pg.log" \
    -o "-c listen_addresses= -c unix_socket_directories=$tmp -c shared_buffers=16MB -c fsync=off" start
  ok=0
  if createdb -h "$tmp" -U pd restaurado &&
    pg_restore -h "$tmp" -U pd -d restaurado --no-owner --exit-on-error "$dump"; then
    origem="$(psql -tAc "$Q_TABELAS")"
    copia="$(psql -h "$tmp" -U pd -d restaurado -tAc "$Q_TABELAS")"
    if [ "$origem" = "$copia" ] && [ "${copia:-0}" -gt 0 ]; then
      log "restauração ok: $copia tabelas"
      ok=1
    else
      log "ERRO na restauração: $copia de $origem tabelas"
    fi
  else
    log "ERRO: pg_restore falhou"
  fi
  pg_ctl -D "$tmp/data" -s -m fast stop || true
  rm -rf "$tmp"
  [ "$ok" = 1 ]
}

rodar() {
  carimbo="$(date '+%Y-%m-%d_%H%M%S')"
  arquivo="$DIR/pd_$carimbo.dump"
  log "backup: iniciando $arquivo"
  if ! pg_dump -Fc -f "$arquivo.parcial"; then
    rm -f "$arquivo.parcial"
    log "ERRO: pg_dump falhou"
    return 1
  fi
  mv "$arquivo.parcial" "$arquivo"
  chmod 600 "$arquivo"
  if ! verificar "$arquivo"; then
    mv "$arquivo" "$arquivo.falhou"
    log "ERRO: o dump não passou no teste de restauração (guardado como $arquivo.falhou)"
    return 1
  fi
  touch "$DIR/ULTIMO_OK"
  # Retenção: os MANTER mais recentes que passaram no teste; falhas com mais de 7 dias saem.
  ls -1t "$DIR"/pd_*.dump | tail -n +"$((MANTER + 1))" | xargs -r rm -f
  find "$DIR" -name 'pd_*.dump.falhou' -mtime +7 -exec rm -f {} +
  log "backup ok: $arquivo ($(du -h "$arquivo" | cut -f1))"
}

# Segundos até a próxima HORA (HH:MM, hora local do TZ), só com aritmética.
segundos_ate() {
  agora=$(( $(date +%-H) * 3600 + $(date +%-M) * 60 + $(date +%-S) ))
  h="${HORA%%:*}"; m="${HORA##*:}"
  alvo=$(( ${h#0} * 3600 + ${m#0} * 60 ))
  espera=$(( (alvo - agora + 86400) % 86400 ))
  [ "$espera" -eq 0 ] && espera=86400
  echo "$espera"
}

if [ "${1:-}" = agora ]; then
  rodar
  exit $?
fi

log "agendador iniciado: backup diário às $HORA (${TZ:-UTC}), mantendo $MANTER"
# Sem backup verificado nas últimas 24 h (container novo ou parado): faz um agora.
if ! find "$DIR/ULTIMO_OK" -mmin -1440 2>/dev/null | grep -q .; then
  rodar || true
fi
while true; do
  sleep "$(segundos_ate)"
  rodar || true
done
