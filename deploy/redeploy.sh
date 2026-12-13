#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/rusin}"
DOMAIN="${DOMAIN:-api.ruseen.ru}"
EMAIL="${EMAIL:-}"

log() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31mОшибка: %s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "запустите от root: sudo bash redeploy.sh"
[ -f "$APP_DIR/.env" ] || die "нет $APP_DIR/.env — сначала выполните install.sh"

cd "$APP_DIR"

log "Обновление кода"
git fetch --quiet origin
git reset --hard origin/main

log "Сборка образа"
docker build -t rusin-api .

log "Перезапуск контейнера"
mkdir -p "$APP_DIR/data"
docker rm -f rusin-api >/dev/null 2>&1 || true
docker run -d --restart=always --name rusin-api \
  -p 127.0.0.1:3001:3001 \
  -v "$APP_DIR/data:/app/data" \
  --env-file .env rusin-api

log "Проверка API"
healthy=0
for _ in $(seq 1 40); do
  if curl -fsS http://127.0.0.1:3001/api/health >/dev/null 2>&1; then healthy=1; break; fi
  sleep 2
done
if [ "$healthy" != "1" ]; then
  docker logs --tail 60 rusin-api || true
  die "API не поднялся на 127.0.0.1:3001"
fi
curl -sS http://127.0.0.1:3001/api/health; echo

log "Настройка nginx"
cat > /etc/nginx/sites-available/rusin-api <<NGINX
server {
    listen 80;
    server_name $DOMAIN;
    client_max_body_size 2m;

    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_connect_timeout 15s;
        proxy_send_timeout 180s;
        proxy_read_timeout 180s;
    }
}
NGINX
ln -sf /etc/nginx/sites-available/rusin-api /etc/nginx/sites-enabled/rusin-api
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx

log "Проверка через nginx"
nginx_ok=0
for _ in $(seq 1 15); do
  if curl -fsS -H "Host: $DOMAIN" http://127.0.0.1/api/health >/dev/null 2>&1; then
    nginx_ok=1
    break
  fi
  sleep 2
done
if [ "$nginx_ok" != "1" ]; then
  echo "nginx не проксирует API. Диагностика:"
  ls -l /etc/nginx/sites-enabled/ || true
  nginx -T 2>/dev/null | grep -n "server_name\|proxy_pass" | head -20 || true
  die "проверьте конфиг nginx"
fi
curl -sS -H "Host: $DOMAIN" http://127.0.0.1/api/health; echo

if [ -d "/etc/letsencrypt/live/$DOMAIN" ]; then
  log "Сертификат уже есть"
else
  if [ -z "$EMAIL" ]; then
    read -r -p "Email для Let's Encrypt: " EMAIL
  fi
  log "Выпуск сертификата"
  if ! certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos -m "$EMAIL" --redirect; then
    echo "certbot не смог выдать сертификат: проверьте, что $DOMAIN указывает на этот сервер и порт 80 доступен."
    exit 1
  fi
fi

log "Проверка HTTPS"
curl -fsS "https://$DOMAIN/api/health"; echo
log "Готово"
echo "API: https://$DOMAIN"
