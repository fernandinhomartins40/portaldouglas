#!/usr/bin/env bash
# =============================================================================
# Portal Douglas: preparação do HOST da VPS (Ubuntu 22.04), como root.
# Modelo: fuseaprova deploy/setup-host.sh.
#
# Uso (o job "host" do workflow envia e roda a cada deploy; idempotente):
#   VPS_IP=<ip> bash /root/portaldouglas/deploy/setup-host.sh --email voce@exemplo.com
#
# O que faz:
#   1. instala o que faltar: docker + compose, rsync, curl, nginx, certbot;
#   2. cria /root/portaldouglas/{deploy,estado,backups} e /srv/portaldouglas/midia;
#   3. instala o site do nginx (nginx-host/portaldouglas.com, vindo de
#      infra/nginx) com as portas do .env e o snippet de segurança; o 301 do
#      www só entra se www.portaldouglas.com resolver para esta VPS;
#   4. `nginx -t` antes de QUALQUER reload; se falhar, volta o arquivo anterior;
#   5. certificado com `certbot --nginx` só para os nomes que resolvem aqui.
#
# NÃO mexe em sites de outros domínios, no sshd, no firewall nem em containers.
# =============================================================================
set -euo pipefail

export DEBIAN_FRONTEND=noninteractive
DOMINIO=portaldouglas.com
DOMINIO_WWW=www.portaldouglas.com
RAIZ=/root/portaldouglas
MIDIA=/srv/portaldouglas/midia
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MODELO_SITE="$DIR/nginx-host/portaldouglas.com"
SNIPPET="$DIR/nginx-host/portaldouglas-seguranca.conf"
SITE_DISPONIVEL=/etc/nginx/sites-available/portaldouglas.com
SITE_ATIVO=/etc/nginx/sites-enabled/portaldouglas.com
MARCA_SITE=/etc/nginx/.portaldouglas-site.sha256

log()   { printf '[setup-host %s] %s\n' "$(date '+%H:%M:%S')" "$*"; }
aviso() { printf '[setup-host %s] AVISO: %s\n' "$(date '+%H:%M:%S')" "$*" >&2; }
fail()  { printf '[setup-host %s] ERRO: %s\n' "$(date '+%H:%M:%S')" "$*" >&2; exit 1; }

EMAIL=""
while (($#)); do
  case "$1" in
    --email) EMAIL="${2:-}"; shift 2 ;;
    --email=*) EMAIL="${1#*=}"; shift ;;
    *) fail "opção desconhecida: $1 (use --email voce@exemplo.com)" ;;
  esac
done
[[ "$EMAIL" =~ ^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]] || fail "informe um e-mail válido em --email (avisos do Let's Encrypt)"
[[ "$(id -u)" == 0 ]] || fail "rode como root"
[[ -f "$MODELO_SITE" && -f "$SNIPPET" ]] || fail "não achei $MODELO_SITE ou $SNIPPET"
VPS_IP="${VPS_IP:-$(hostname -I | awk '{print $1}')}"
[[ "$VPS_IP" =~ ^[0-9.]+$ ]] || fail "VPS_IP inválido: $VPS_IP"

# Portas e pasta de mídias: as do .env (se existir) ou o padrão.
ler_env() { [[ -f "$DIR/.env" ]] && grep -E "^$1=" "$DIR/.env" | tail -n 1 | cut -d= -f2- || true; }
PORTA_PORTAL="$(ler_env PD_PORTA_PORTAL)"; PORTA_PORTAL="${PORTA_PORTAL:-3900}"
PORTA_API="$(ler_env PD_PORTA_API)";       PORTA_API="${PORTA_API:-3901}"
PORTA_API2="$(ler_env PD_PORTA_API2)";     PORTA_API2="${PORTA_API2:-3902}"
for p in "$PORTA_PORTAL" "$PORTA_API" "$PORTA_API2"; do [[ "$p" =~ ^[0-9]{4,5}$ ]] || fail "porta inválida no .env: $p"; done

# ---------------------------------------------------------------------------
# 1. Pacotes
# ---------------------------------------------------------------------------
faltando=()
for p in rsync curl ca-certificates openssl nginx certbot python3-certbot-nginx util-linux iproute2; do
  dpkg -s "$p" >/dev/null 2>&1 || faltando+=("$p")
done
if ((${#faltando[@]})); then
  log "instalando: ${faltando[*]}"
  apt-get update -q
  apt-get install -y -q --no-install-recommends "${faltando[@]}"
fi

if ! command -v docker >/dev/null 2>&1; then
  log "instalando o Docker (repositório oficial) ..."
  . /etc/os-release
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -q
  apt-get install -y -q docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  systemctl enable --now docker
fi
docker compose version >/dev/null 2>&1 || apt-get install -y -q docker-compose-plugin || fail "sem docker compose v2"

# ---------------------------------------------------------------------------
# 2. Diretórios (o nginx do host lê as mídias: 755 e arquivos 644)
# ---------------------------------------------------------------------------
# Mídias fora de /root (que é 700): o www-data do nginx precisa ler.
mkdir -p "$RAIZ/deploy" "$RAIZ/estado" "$RAIZ/backups" "$MIDIA" /var/cache/nginx/portaldouglas
chmod 700 "$RAIZ" "$RAIZ/estado" "$RAIZ/backups"
chown 1000:1000 "$MIDIA"
chmod 755 "$MIDIA"

# ---------------------------------------------------------------------------
# 3. DNS e conflitos
# ---------------------------------------------------------------------------
resolve_para_vps() { getent ahostsv4 "$1" 2>/dev/null | awk '{print $1}' | sort -u | grep -x "$VPS_IP" >/dev/null; }
APEX_OK=0; WWW_OK=0
if resolve_para_vps "$DOMINIO"; then APEX_OK=1; else aviso "$DOMINIO NÃO resolve para $VPS_IP (DNS)."; fi
if resolve_para_vps "$DOMINIO_WWW"; then WWW_OK=1; else log "$DOMINIO_WWW não resolve para $VPS_IP: o 301 do www fica de fora por enquanto."; fi

for nome in "$DOMINIO" "$DOMINIO_WWW"; do
  outros="$(grep -rlE "server_name[^;]*[[:space:]]${nome//./\\.}([[:space:];]|$)" /etc/nginx/sites-enabled/ /etc/nginx/conf.d/ 2>/dev/null \
            | grep -vx "$SITE_ATIVO" || true)"
  [[ -z "$outros" ]] || fail "$nome já aparece em outro site do nginx: $outros. Resolva à mão antes."
done

# ---------------------------------------------------------------------------
# 4. Site do nginx do host
# ---------------------------------------------------------------------------
gerado="$(mktemp)"
trap 'rm -f -- "$gerado"' EXIT
sed -e "s/__PORTA_PORTAL__/$PORTA_PORTAL/g" -e "s/__PORTA_API__/$PORTA_API/g" \
    -e "s/__PORTA_API2__/$PORTA_API2/g" -e "s#__MIDIA__#$MIDIA#g" "$MODELO_SITE" > "$gerado"
if (( WWW_OK )); then
  sed -i -e '/^# >>> WWW$/d' -e '/^# <<< WWW$/d' "$gerado"
else
  sed -i -e '/^# >>> WWW$/,/^# <<< WWW$/d' "$gerado"
fi
# Sem IPv6 no kernel, `listen [::]:80` derrubaria o nginx inteiro.
[[ -e /proc/net/if_inet6 ]] || sed -i '/listen \[::\]:/d' "$gerado"
install -m 644 "$SNIPPET" /etc/nginx/snippets/portaldouglas-seguranca.conf

sha_novo="$(cat "$gerado" "$SNIPPET" | sha256sum | awk '{print $1}')"
sha_antigo="$(cat "$MARCA_SITE" 2>/dev/null || true)"

if [[ -f "$SITE_DISPONIVEL" && "$sha_novo" == "$sha_antigo" ]]; then
  # O arquivo instalado já tem os blocos 443 do certbot: não sobrescreve.
  log "site do nginx sem mudança; mantendo o arquivo atual (com o TLS do certbot)"
else
  backup_site=""
  if [[ -f "$SITE_DISPONIVEL" ]]; then
    backup_site="$SITE_DISPONIVEL.anterior-$(date '+%Y%m%d%H%M%S')"
    cp -p "$SITE_DISPONIVEL" "$backup_site"
  fi
  install -m 644 "$gerado" "$SITE_DISPONIVEL"
  ln -sfn "$SITE_DISPONIVEL" "$SITE_ATIVO"
  if nginx -t 2>&1; then
    systemctl reload nginx
    printf '%s\n' "$sha_novo" > "$MARCA_SITE"
    log "site instalado: $SITE_DISPONIVEL (nginx recarregado)"
  else
    aviso "nginx -t falhou com o site novo; voltando ao estado anterior"
    if [[ -n "$backup_site" ]]; then cp -p "$backup_site" "$SITE_DISPONIVEL"; else rm -f -- "$SITE_ATIVO" "$SITE_DISPONIVEL"; fi
    nginx -t >/dev/null 2>&1 && systemctl reload nginx || true
    fail "configuração do nginx inválida; nada foi recarregado com ela"
  fi
fi
systemctl enable --now nginx >/dev/null 2>&1 || true

# ---------------------------------------------------------------------------
# 5. Certificado (Let's Encrypt via certbot --nginx)
# ---------------------------------------------------------------------------
if (( ! APEX_OK )); then
  aviso "sem DNS de $DOMINIO apontando para $VPS_IP: certificado NÃO emitido. Ajuste o DNS e rode de novo."
  exit 0
fi
nomes=(-d "$DOMINIO")
(( WWW_OK )) && nomes+=(-d "$DOMINIO_WWW")

log "certbot --nginx para: ${nomes[*]}"
# --keep-until-expiring: não reemite à toa; --expand: inclui o www quando ele
# passar a resolver; --redirect: HTTP -> HTTPS.
certbot --nginx --non-interactive --agree-tos -m "$EMAIL" \
  --cert-name portaldouglas.com --keep-until-expiring --expand --redirect "${nomes[@]}" \
  || fail "o certbot falhou (DNS, porta 80 fechada ou limite do Let's Encrypt). Veja /var/log/letsencrypt/letsencrypt.log"

nginx -t >/dev/null 2>&1 || fail "nginx -t falhou depois do certbot"
systemctl reload nginx
printf '%s\n' "$sha_novo" > "$MARCA_SITE"
log "pronto. Teste: curl -I https://$DOMINIO"
