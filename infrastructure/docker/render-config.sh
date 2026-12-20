#!/usr/bin/env bash
# Writes the server's env files from the deploy configuration that the GitHub
# deploy job sends (KEY=VALUE lines from the lkfashionmart-production
# environment). Creates the private database certificates on first use.
#   render-config.sh <config-file>        (root only)
set -euo pipefail
umask 077

config="${1:?usage: render-config.sh <config-file>}"
ETC_DIR="${ETC_DIR:-/etc/sites/lkfashionmart}"
die() { echo "Configuration error: $*" >&2; exit 1; }
[[ "$(id -u)" == 0 ]] || die "run as root."

# Container user ids (see the Dockerfile and the official postgres/redis images).
API_UID=61001; WEB_UID=61002; PG_UID=999; REDIS_UID=999; REDIS_GID=1000

allowed=" DOMAIN BETTER_AUTH_SECRET ORDER_PII_ENCRYPTION_KEY NEXT_SERVER_ACTIONS_ENCRYPTION_KEY
 POSTGRES_ADMIN_PASSWORD POSTGRES_MIGRATOR_PASSWORD POSTGRES_RUNTIME_PASSWORD REDIS_PASSWORD
 R2_ACCOUNT_ID R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY R2_BUCKET_NAME GTM_CONTAINER_ID
 CSP_EXTRA_CONNECT_SOURCES CSP_EXTRA_SCRIPT_SOURCES
 PATHAO_CLIENT_ID PATHAO_CLIENT_SECRET PATHAO_USERNAME PATHAO_PASSWORD PATHAO_WEBHOOK_SECRET
 REPORTING_SERVICE_TOKEN_SHA256 REGISTRY_USER REGISTRY_TOKEN "
allowed=" ${allowed//$'\n'/ } "
declare -A v=()
while IFS= read -r line || [[ -n "$line" ]]; do
  [[ -z "$line" ]] && continue
  [[ "$line" =~ ^([A-Z0-9_]+)=(.*)$ ]] || die "malformed line."
  key="${BASH_REMATCH[1]}"; value="${BASH_REMATCH[2]}"
  [[ "$allowed" == *" $key "* ]] || die "unknown setting $key."
  [[ "$value" != *"'"* && "$value" != *$'\r'* ]] || die "$key contains an unsupported character."
  v[$key]="$value"
done < "$config"

for key in DOMAIN BETTER_AUTH_SECRET ORDER_PII_ENCRYPTION_KEY NEXT_SERVER_ACTIONS_ENCRYPTION_KEY \
  POSTGRES_ADMIN_PASSWORD POSTGRES_MIGRATOR_PASSWORD POSTGRES_RUNTIME_PASSWORD REDIS_PASSWORD \
  R2_ACCOUNT_ID R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY R2_BUCKET_NAME; do
  [[ -n "${v[$key]:-}" ]] || die "$key is not set in the GitHub environment."
done
for key in POSTGRES_ADMIN_PASSWORD POSTGRES_MIGRATOR_PASSWORD POSTGRES_RUNTIME_PASSWORD REDIS_PASSWORD; do
  [[ "${v[$key]}" =~ ^[A-Za-z0-9]{24,}$ ]] || die "$key must be at least 24 letters and digits."
done
[[ "${v[DOMAIN]}" =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$ ]] || die "DOMAIN is not a domain name."
pathao=0
for key in PATHAO_CLIENT_ID PATHAO_CLIENT_SECRET PATHAO_USERNAME PATHAO_PASSWORD PATHAO_WEBHOOK_SECRET; do
  [[ -n "${v[$key]:-}" ]] && pathao=$((pathao + 1))
done
(( pathao == 0 || pathao == 5 )) || die "set all five PATHAO_* secrets, or none."
[[ "${v[REPORTING_SERVICE_TOKEN_SHA256]:-}" =~ ^([0-9a-f]{64})?$ ]] \
  || die "REPORTING_SERVICE_TOKEN_SHA256 must be a lowercase SHA-256 hash, not the token itself."
# Optional extra CSP origins: exact, verified https origins only (no wildcards).
for key in CSP_EXTRA_CONNECT_SOURCES CSP_EXTRA_SCRIPT_SOURCES; do
  for origin in ${v[$key]:-}; do
    [[ "$origin" =~ ^https://([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}(:[0-9]{1,5})?$ ]] \
      || die "$key entries must be exact https:// origins without wildcards or paths."
  done
done

install -d -m 0750 "$ETC_DIR" "$ETC_DIR/pki" "$ETC_DIR/secrets"

# Atomic write with owner and mode:  write <file> <owner:group> <mode>   (content on stdin)
write() {
  local tmp; tmp="$(mktemp "$(dirname "$1")/.tmp.XXXXXX")"
  cat > "$tmp"; chown "$2" "$tmp"; chmod "$3" "$tmp"; mv -f "$tmp" "$1"
}
q() { [[ -n "${v[$1]:-}" ]] && printf "%s='%s'" "$1" "${v[$1]}" || printf '%s=' "$1"; }

# Private certificate authority for PostgreSQL, created once (the API verifies it).
pki="$ETC_DIR/pki"
if [[ ! -s "$pki/ca.crt" || ! -s "$pki/server.key" ]]; then
  openssl ecparam -name prime256v1 -genkey -noout -out "$pki/ca.key"
  openssl req -x509 -new -key "$pki/ca.key" -sha256 -days 3650 -subj "/CN=LK Fashion Mart database CA" \
    -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign" -out "$pki/ca.crt"
  openssl ecparam -name prime256v1 -genkey -noout -out "$pki/server.key"
  openssl req -new -key "$pki/server.key" -subj "/CN=postgres" -out "$pki/server.csr"
  printf 'subjectAltName=DNS:postgres\nbasicConstraints=CA:FALSE\nkeyUsage=digitalSignature\nextendedKeyUsage=serverAuth\n' > "$pki/server.ext"
  openssl x509 -req -in "$pki/server.csr" -CA "$pki/ca.crt" -CAkey "$pki/ca.key" -CAcreateserial \
    -days 1825 -sha256 -extfile "$pki/server.ext" -out "$pki/server.crt" 2>/dev/null
  rm -f "$pki/server.csr" "$pki/server.ext" "$pki/ca.srl"
  chmod 0644 "$pki/ca.crt" "$pki/server.crt"; chmod 0600 "$pki/ca.key"
  chown "$PG_UID:$PG_UID" "$pki/server.key"; chmod 0600 "$pki/server.key"
fi

printf '%s' "${v[POSTGRES_ADMIN_PASSWORD]}"    | write "$ETC_DIR/secrets/pg_admin_password"    "$PG_UID:$PG_UID" 0400
printf '%s' "${v[POSTGRES_MIGRATOR_PASSWORD]}" | write "$ETC_DIR/secrets/pg_migrator_password" "$PG_UID:$PG_UID" 0400
printf '%s' "${v[POSTGRES_RUNTIME_PASSWORD]}"  | write "$ETC_DIR/secrets/pg_runtime_password"  "$PG_UID:$PG_UID" 0400

# redis.acl has no comment syntax. The rate limiter wraps its keys in {braces}, so the
# application user is allowed both key shapes: lkfashionmart:* and {lkfashionmart:*.
write "$ETC_DIR/redis.acl" "$REDIS_UID:$REDIS_GID" 0400 <<ACL
user default on nopass -@all +ping
user lkfashionmart on >${v[REDIS_PASSWORD]} ~lkfashionmart:* ~{lkfashionmart:* &* +@all -@admin -@dangerous +info
ACL

domain="${v[DOMAIN]}"
write "$ETC_DIR/runtime.env" "$API_UID:$API_UID" 0400 <<ENV
CLIENT_URL=https://$domain
BETTER_AUTH_URL=https://$domain
$(q BETTER_AUTH_SECRET)
BETTER_AUTH_IP_ADDRESS_HEADER=x-real-ip
BETTER_AUTH_REDIS_KEY_PREFIX=lkfashionmart:auth:
CART_REDIS_KEY_PREFIX=lkfashionmart:cart:
THROTTLER_REDIS_KEY_PREFIX=lkfashionmart:throttler:
CATALOG_CACHE_KEY_PREFIX=lkfashionmart:catalog:
$(q ORDER_PII_ENCRYPTION_KEY)
POSTGRES_HOST=postgres
POSTGRES_PORT=5432
POSTGRES_DB=lkfashionmart_production
POSTGRES_USER=lkfashionmart_runtime
POSTGRES_PASSWORD=${v[POSTGRES_RUNTIME_PASSWORD]}
POSTGRES_SSL_CA_FILE=/run/secrets/postgres_ca
REDIS_URL=redis://lkfashionmart:${v[REDIS_PASSWORD]}@redis:6379/0
$(q R2_ACCOUNT_ID)
$(q R2_ACCESS_KEY_ID)
$(q R2_SECRET_ACCESS_KEY)
$(q R2_BUCKET_NAME)
$(q PATHAO_CLIENT_ID)
$(q PATHAO_CLIENT_SECRET)
$(q PATHAO_USERNAME)
$(q PATHAO_PASSWORD)
$(q PATHAO_WEBHOOK_SECRET)
$(q REPORTING_SERVICE_TOKEN_SHA256)
ENV

write "$ETC_DIR/migration.env" "$API_UID:$API_UID" 0400 <<ENV
POSTGRES_HOST=postgres
POSTGRES_PORT=5432
POSTGRES_DB=lkfashionmart_production
POSTGRES_USER=lkfashionmart_runtime
MIGRATION_POSTGRES_USER=lkfashionmart_migrator
MIGRATION_POSTGRES_PASSWORD=${v[POSTGRES_MIGRATOR_PASSWORD]}
POSTGRES_SSL_CA_FILE=/run/secrets/postgres_ca
ENV

write "$ETC_DIR/web.env" "$WEB_UID:$WEB_UID" 0400 <<ENV
CLIENT_URL=https://$domain
API_INTERNAL_URL=http://api:3001
$(q NEXT_SERVER_ACTIONS_ENCRYPTION_KEY)
$(q GTM_CONTAINER_ID)
$(q CSP_EXTRA_CONNECT_SOURCES)
$(q CSP_EXTRA_SCRIPT_SOURCES)
ENV

echo "Configuration written to $ETC_DIR."
