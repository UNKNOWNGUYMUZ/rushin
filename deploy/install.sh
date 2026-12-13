#!/usr/bin/env bash
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/UNKNOWNGUYMUZ/rushin.git}"
APP_DIR="${APP_DIR:-/opt/rusin}"
DOMAIN="${DOMAIN:-api.ruseen.ru}"
EMAIL="${EMAIL:-}"

log() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31mОшибка: %s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "запустите от root: sudo bash install.sh"

log "Пакеты"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y git curl ca-certificates docker.io nginx
apt-get install -y certbot python3-certbot-nginx || apt-get install -y certbot
systemctl enable --now docker

log "Swap"
if [ ! -f /swapfile ]; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
free -h | sed -n '1,3p'
df -h / | tail -n 1

log "Код"
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" fetch --quiet origin
  git -C "$APP_DIR" reset --hard origin/main
else
  git clone "$REPO_URL" "$APP_DIR"
fi
cd "$APP_DIR"
[ -f server/certs/russian_trusted_root_ca.pem ] || die "нет сертификата НУЦ в server/certs"

log "Ключи GigaChat"
if [ -z "${GIGACHAT_CLIENT_ID:-}" ]; then
  read -r -p "GIGACHAT_CLIENT_ID: " GIGACHAT_CLIENT_ID
fi
if [ -z "${GIGACHAT_CLIENT_SECRET:-}" ]; then
  read -r -s -p "GIGACHAT_CLIENT_SECRET: " GIGACHAT_CLIENT_SECRET
  echo
fi
[ -n "$GIGACHAT_CLIENT_ID" ] || die "пустой GIGACHAT_CLIENT_ID"
[ -n "$GIGACHAT_CLIENT_SECRET" ] || die "пустой GIGACHAT_CLIENT_SECRET"

umask 077
cat > .env <<EOF
NODE_ENV=production
PORT=3001
CLIENT_ORIGIN=https://ruseen.ru
GIGACHAT_CLIENT_ID=$GIGACHAT_CLIENT_ID
GIGACHAT_CLIENT_SECRET=$GIGACHAT_CLIENT_SECRET
GIGACHAT_SCOPE=GIGACHAT_API_PERS
GIGACHAT_MODEL=GigaChat
EOF
chmod 600 .env

log "Сборка образа (3-8 минут)"
docker build -t rusin-api .

log "Запуск контейнера"
mkdir -p "$APP_DIR/data"
docker rm -f rusin-api >/dev/null 2>&1 || true
docker run -d --restart=always --name rusin-api \
  -p 127.0.0.1:3001:3001 \
  -v "$APP_DIR/data:/app/data" \
  --env-file .env rusin-api

log "Проверка API"
healthy=0
for _ in $(seq 1 30); do
  if curl -fsS http://127.0.0.1:3001/api/health >/dev/null 2>&1; then healthy=1; break; fi
  sleep 2
done
if [ "$healthy" != "1" ]; then
  docker logs --tail 60 rusin-api || true
  die "API не поднялся"
fi
curl -sS http://127.0.0.1:3001/api/health; echo

log "nginx"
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

log "DNS"
resolved="$(getent hosts "$DOMAIN" | awk '{print $1; exit}' || true)"
if [ -z "$resolved" ]; then
  cat <<EOF
DNS для $DOMAIN пока не настроен.
Добавьте в reg.ru A-запись: имя api, значение IP этого сервера, TTL 300.
Затем выполните:
  certbot --nginx -d $DOMAIN
API при этом уже работает локально.
EOF
  exit 0
fi
echo "$DOMAIN -> $resolved"

if [ -z "$EMAIL" ]; then
  read -r -p "Email для Let's Encrypt: " EMAIL
fi

log "HTTPS"
if certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos -m "$EMAIL" --redirect; then
  curl -fsS "https://$DOMAIN/api/health" && echo
  log "Готово"
  echo "API доступен: https://$DOMAIN"
else
  echo "certbot не выдал сертификат. Проверьте, что $DOMAIN указывает на этот сервер и порт 80 открыт."
  exit 1
fi
