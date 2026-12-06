#!/usr/bin/env bash
# One-time server preparation: creates every secret, the private database
# certificate authority, and the env files the containers read.
#
#   sudo ./init-server.sh <domain>        e.g. lkfashionmart.com
#
# It refuses to run twice, so it can never overwrite existing secrets.
# ETC_DIR and SITE_DIR can be overridden (the smoke test does this).
set -euo pipefail
umask 077

domain="${1:-}"
OPS="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ETC_DIR="${ETC_DIR:-/etc/sites/lkfashionmart}"
SITE_DIR="${SITE_DIR:-/srv/sites/lkfashionmart}"

[[ "$domain" =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$ ]] || {
  echo "Usage: init-server.sh <domain>   (for example lkfashionmart.com)" >&2; exit 2; }
[[ "$(id -u)" == 0 ]] || { echo "Run as root." >&2; exit 1; }
[[ ! -e "$ETC_DIR/runtime.env" ]] || {
  echo "$ETC_DIR/runtime.env already exists; refusing to overwrite secrets." >&2; exit 1; }
command -v openssl >/dev/null || { echo "openssl is required." >&2; exit 1; }

# Container user ids (see the Dockerfile and the official postgres/redis images).
API_UID=61001; WEB_UID=61002; PG_UID=999; REDIS_UID=999; REDIS_GID=1000

# Alphanumeric secrets are safe inside URLs, SQL and env files.
rand() { openssl rand -base64 96 | tr -dc 'A-Za-z0-9' | cut -c1-"${1:-40}"; }
base64url32() { openssl rand 32 | basenc --base64url -w0 | tr -d '='; }

install -d -m 0750 "$ETC_DIR" "$ETC_DIR/pki" "$ETC_DIR/secrets"
install -d -m 0755 "$SITE_DIR"
install -d -m 0700 "$SITE_DIR/backups"

# ---- private certificate authority for PostgreSQL (the API verifies it) ----
pki="$ETC_DIR/pki"
openssl ecparam -name prime256v1 -genkey -noout -out "$pki/ca.key"
openssl req -x509 -new -key "$pki/ca.key" -sha256 -days 3650 \
  -subj "/CN=LK Fashion Mart database CA" \
  -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign" \
  -out "$pki/ca.crt"
openssl ecparam -name prime256v1 -genkey -noout -out "$pki/server.key"
openssl req -new -key "$pki/server.key" -subj "/CN=postgres" -out "$pki/server.csr"
printf 'subjectAltName=DNS:postgres\nbasicConstraints=CA:FALSE\nkeyUsage=digitalSignature\nextendedKeyUsage=serverAuth\n' > "$pki/server.ext"
openssl x509 -req -in "$pki/server.csr" -CA "$pki/ca.crt" -CAkey "$pki/ca.key" -CAcreateserial \
  -days 1825 -sha256 -extfile "$pki/server.ext" -out "$pki/server.crt" 2>/dev/null
rm -f "$pki/server.csr" "$pki/server.ext" "$pki/ca.srl"
chmod 0644 "$pki/ca.crt" "$pki/server.crt"
chmod 0600 "$pki/ca.key"                       # stays root-only; never mounted
chown "$PG_UID:$PG_UID" "$pki/server.key"; chmod 0600 "$pki/server.key"

# ---- generated secrets -----------------------------------------------------
pg_admin="$(rand)"; pg_migrator="$(rand)"; pg_runtime="$(rand)"; redis_password="$(rand)"
auth_secret="$(base64url32)"; pii_key="$(base64url32)"; actions_key="$(openssl rand -base64 32)"

write() { # write <file> <owner:group> <mode>  (content on stdin)
  cat > "$1"; chown "$2" "$1"; chmod "$3" "$1"; }

printf '%s' "$pg_admin"    | write "$ETC_DIR/secrets/pg_admin_password"    "$PG_UID:$PG_UID" 0400
printf '%s' "$pg_migrator" | write "$ETC_DIR/secrets/pg_migrator_password" "$PG_UID:$PG_UID" 0400
printf '%s' "$pg_runtime"  | write "$ETC_DIR/secrets/pg_runtime_password"  "$PG_UID:$PG_UID" 0400

# redis.acl has no comment syntax. The rate limiter wraps its keys in {braces}, so the
# application user is allowed both key shapes: lkfashionmart:* and {lkfashionmart:*.
write "$ETC_DIR/redis.acl" "$REDIS_UID:$REDIS_GID" 0400 <<ACL
user default on nopass -@all +ping
user lkfashionmart on >$redis_password ~lkfashionmart:* ~{lkfashionmart:* &* +@all -@admin -@dangerous +info
ACL

write "$ETC_DIR/runtime.env" "$API_UID:$API_UID" 0400 <<ENV
# API runtime settings and secrets. Read by the api container only.
CLIENT_URL=https://$domain
BETTER_AUTH_URL=https://$domain
BETTER_AUTH_SECRET=$auth_secret
BETTER_AUTH_TRUSTED_PROXIES=172.29.40.10
BETTER_AUTH_REDIS_KEY_PREFIX=lkfashionmart:auth:
CART_REDIS_KEY_PREFIX=lkfashionmart:cart:
THROTTLER_REDIS_KEY_PREFIX=lkfashionmart:throttler:
CATALOG_CACHE_KEY_PREFIX=lkfashionmart:catalog:
# Protects saved order data. Keep it stable and keep an offline copy.
ORDER_PII_ENCRYPTION_KEY=$pii_key

POSTGRES_HOST=postgres
POSTGRES_PORT=5432
POSTGRES_DB=lkfashionmart_production
POSTGRES_USER=lkfashionmart_runtime
POSTGRES_PASSWORD=$pg_runtime
POSTGRES_SSL_CA_FILE=/run/secrets/postgres_ca
REDIS_URL=redis://lkfashionmart:$redis_password@redis:6379/0

# Cloudflare R2 (product images). Fill these in when the bucket exists.
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET_NAME=lkfashionmart-media

# Pathao courier. Leave all five empty to keep it disabled; set all five to enable.
PATHAO_CLIENT_ID=
PATHAO_CLIENT_SECRET=
PATHAO_USERNAME=
PATHAO_PASSWORD=
PATHAO_WEBHOOK_SECRET=
ENV

write "$ETC_DIR/migration.env" "$API_UID:$API_UID" 0400 <<ENV
# Used only by the one-off migration container.
POSTGRES_HOST=postgres
POSTGRES_PORT=5432
POSTGRES_DB=lkfashionmart_production
POSTGRES_USER=lkfashionmart_runtime
MIGRATION_POSTGRES_USER=lkfashionmart_migrator
MIGRATION_POSTGRES_PASSWORD=$pg_migrator
POSTGRES_SSL_CA_FILE=/run/secrets/postgres_ca
ENV

write "$ETC_DIR/web.env" "$WEB_UID:$WEB_UID" 0400 <<ENV
# Storefront settings. No database or provider credentials.
CLIENT_URL=https://$domain
API_INTERNAL_URL=http://api:3001
NEXT_SERVER_ACTIONS_ENCRYPTION_KEY=$actions_key
# Optional Google Tag Manager container (GTM-XXXXXXX). Empty disables analytics.
GTM_CONTAINER_ID=
ENV

# ---- scheduled database backups -------------------------------------------
if [[ -d /etc/cron.d && -z "${NO_CRON:-}" ]]; then
  cat > /etc/cron.d/lkfashionmart-backup <<CRON
# Database backup every 6 hours; the script keeps 14 days.
17 */6 * * * root $OPS/backup.sh 2>&1 | logger -t lkfashionmart-backup
CRON
  chmod 0644 /etc/cron.d/lkfashionmart-backup
fi

cat <<DONE
Created:
  $ETC_DIR/{runtime,migration,web}.env, redis.acl, secrets/, pki/
  $SITE_DIR/backups

Do now: copy the order-data encryption key to a safe place OFF this server.
  sudo grep ORDER_PII_ENCRYPTION_KEY $ETC_DIR/runtime.env
Without it, saved order data cannot be read, and backups are not enough.
DONE
