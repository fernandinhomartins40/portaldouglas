# =============================================================================
# Site do nginx do HOST para o Portal Douglas
# (/etc/nginx/sites-available/portaldouglas.com, link em sites-enabled)
#
# Instalado pelo deploy/setup-host.sh, que troca __PORTA_PORTAL__, __PORTA_API__,
# __PORTA_API2__ e __MIDIA__ pelos valores do .env. Depois, o `certbot --nginx`
# acrescenta a este arquivo os blocos `listen 443 ssl` e o redirecionamento
# HTTP -> HTTPS. Não edite na VPS: mude aqui e rode o setup-host.sh de novo.
#
#   portaldouglas.com      -> portal (Next) em 127.0.0.1:__PORTA_PORTAL__
#   portaldouglas.com/api/ -> api em 127.0.0.1:__PORTA_API__ (2ª réplica :__PORTA_API2__ desligada)
#   portaldouglas.com/midia/ -> arquivos do disco (__MIDIA__), sem passar pelo Node
#   www.portaldouglas.com  -> 301 para https://portaldouglas.com
#
# Por que /api no mesmo domínio (e não api.portaldouglas.com):
# - o contrato público já é /api/public/... e o portal chama esses caminhos;
# - a sessão é cookie httpOnly: mesma origem = sem CORS, sem cookie de
#   domínio compartilhado e SameSite=Lax funcionando para o painel e o app;
# - um certificado e um bloco a menos; a Cloudflare na frente cacheia /api/public
#   pela mesma regra de domínio.
#
# Nomes de cache/map/upstream com prefixo pd_ para não colidir com outros sites.
# =============================================================================

# Micro-cache: segura o pico do "Plantão" viral sem derrubar a VPS.
proxy_cache_path /var/cache/nginx/portaldouglas levels=1:2 keys_zone=pd_cache:50m
                 max_size=2g inactive=7d use_temp_path=off;

map $http_upgrade $pd_connection_upgrade {
    default upgrade;
    ""      "";
}

# Quem está logado (cookie de sessão da API) não recebe nem grava cache.
map $http_cookie $pd_sem_cache {
    default            0;
    "~*pd_sessao="     1;
}

upstream pd_portal {
    server 127.0.0.1:__PORTA_PORTAL__;
    keepalive 16;
}

upstream pd_api {
    server 127.0.0.1:__PORTA_API__ max_fails=1 fail_timeout=5s;
    # 2ª réplica: descomente junto com o api2 do docker-compose.yml (exige o
    # rate limit da API no Redis). No deploy, uma reinicia e a outra atende.
    # server 127.0.0.1:__PORTA_API2__ max_fails=1 fail_timeout=5s;
    keepalive 16;
}

server {
    listen 80;
    listen [::]:80;
    server_name portaldouglas.com;

    server_tokens off;
    client_max_body_size 20m;

    # add_header de um location apaga os do server: por isso cada location
    # inclui o snippet de segurança (snippets/portaldouglas-seguranca.conf).
    # A chave do cache inclui o cookie da cidade escolhida (filtro da home).
    proxy_cache_key "$scheme$host$request_uri|$cookie_pd_cidade";

    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header Connection $pd_connection_upgrade;
    proxy_set_header Upgrade $http_upgrade;
    # SOBRESCREVE com o IP real da conexão: o cliente não forja o IP do rate limit.
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-Host $host;
    proxy_connect_timeout 5s;
    proxy_read_timeout 60s;

    # --- Estáticos do Next (nome com hash): cache longo e imutável ------------
    location /_next/static/ {
        proxy_pass http://pd_portal;
        proxy_cache pd_cache;
        proxy_cache_valid 200 30d;
        proxy_ignore_headers Set-Cookie;
        proxy_hide_header Cache-Control;
        add_header Cache-Control "public, max-age=31536000, immutable" always;
        include snippets/portaldouglas-seguranca.conf;
    }

    # Imagens otimizadas pelo Next (a chave inclui a largura e a qualidade).
    location /_next/image {
        proxy_pass http://pd_portal;
        proxy_cache pd_cache;
        proxy_cache_valid 200 7d;
        proxy_cache_use_stale error timeout updating http_500 http_502 http_503 http_504;
        include snippets/portaldouglas-seguranca.conf;
    }

    # --- Mídias (fotos das matérias) direto do disco --------------------------
    location /midia/ {
        alias __MIDIA__/;
        access_log off;
        expires 30d;
        add_header Cache-Control "public, max-age=2592000" always;
        include snippets/portaldouglas-seguranca.conf;
        # Nada de HTML/JS servido daqui (upload malicioso não vira página).
        location ~* \.(html?|js|svg|xml)$ { return 403; }
    }

    # --- API -------------------------------------------------------------------
    # Rotas públicas de leitura: micro-cache de 30 s (mesmo dado para todos).
    location /api/public/ {
        proxy_pass http://pd_api;
        proxy_next_upstream error timeout http_502 http_503;
        proxy_cache pd_cache;
        proxy_cache_methods GET HEAD;
        proxy_cache_valid 200 30s;
        proxy_cache_valid 404 10s;
        proxy_cache_lock on;
        proxy_cache_use_stale error timeout updating http_500 http_502 http_503 http_504;
        proxy_cache_background_update on;
        proxy_cache_bypass $pd_sem_cache;
        proxy_no_cache $pd_sem_cache;
        include snippets/portaldouglas-seguranca.conf;
    }

    # O resto da API (login, painel, envios): nunca em cache.
    location /api/ {
        proxy_pass http://pd_api;
        # Só GET/HEAD são repetidos na outra réplica (padrão do nginx).
        proxy_next_upstream error timeout http_502 http_503;
        add_header Cache-Control "no-store" always;
        include snippets/portaldouglas-seguranca.conf;
    }

    # --- Páginas do portal: cache curto (60 s), stale enquanto atualiza ---------
    location / {
        proxy_pass http://pd_portal;
        proxy_cache pd_cache;
        proxy_cache_methods GET HEAD;
        # O Next manda no-store em páginas dinâmicas; aqui a regra é nossa:
        # 60 s para todo mundo. Respostas com Set-Cookie não entram no cache.
        proxy_ignore_headers Cache-Control Expires;
        proxy_cache_valid 200 301 60s;
        proxy_cache_valid 404 30s;
        proxy_cache_lock on;
        proxy_cache_use_stale error timeout updating http_500 http_502 http_503 http_504;
        proxy_cache_background_update on;
        proxy_cache_bypass $pd_sem_cache;
        proxy_no_cache $pd_sem_cache;
        # O navegador revalida sempre; quem segura o pico é o cache do nginx.
        proxy_hide_header Cache-Control;
        add_header Cache-Control "public, max-age=0, must-revalidate" always;
        include snippets/portaldouglas-seguranca.conf;
    }
}

# >>> WWW
server {
    listen 80;
    listen [::]:80;
    server_name www.portaldouglas.com;
    server_tokens off;
    access_log off;
    return 301 https://portaldouglas.com$request_uri;
}
# <<< WWW
