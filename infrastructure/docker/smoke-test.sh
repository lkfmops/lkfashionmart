#!/usr/bin/env bash
# End-to-end test of the images using the real init, deploy and backup scripts.
# Used by CI before publishing, and runnable locally:
#   infrastructure/docker/smoke-test.sh <api-image> <web-image>
set -Eeuo pipefail

api_image="${1:?api image}"; web_image="${2:?web image}"
OPS="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
work="$(mktemp -d)"
export ETC_DIR="$work/etc" SITE_DIR="$work/site"
export ALLOW_NON_ROOT=1 SKIP_PUBLIC_CHECK=1 DRAIN_SECONDS=0
# Fake host Nginx so deploy.sh exercises its blue/green switch: a site file
# still pointing at the blue port, an enabled symlink, and a stub binary
# that answers -T/-t/-s reload like the real one.
mkdir -p "$work/nginx"
export NGINX_SITE_FILE="$work/nginx/site" NGINX_ENABLED_FILE="$work/nginx/enabled"
export NGINX_UPSTREAM_FILE="$work/nginx/upstream.conf" NGINX_BIN="$work/nginx/fake-nginx"
printf 'server { location / { proxy_pass http://127.0.0.1:3100; } }\n' > "$NGINX_SITE_FILE"
ln -s "$NGINX_SITE_FILE" "$NGINX_ENABLED_FILE"
cat > "$NGINX_BIN" <<'FAKE'
#!/usr/bin/env bash
if [[ "$1" == -T ]]; then cat "$NGINX_SITE_FILE" "$NGINX_UPSTREAM_FILE"; fi
exit 0
FAKE
chmod +x "$NGINX_BIN"
active_port() { [[ "$(cat "$SITE_DIR/active-slot")" == green ]] && echo 3101 || echo 3100; }
export DEPLOY_API_IMAGE="$api_image" DEPLOY_WEB_IMAGE="$web_image"
runner=postgres:16-bookworm   # has bash, openssl and coreutils

dc() { docker compose --project-directory "$OPS" --env-file "$SITE_DIR/release.env" -f "$OPS/compose.yaml" "$@"; }
pass() { echo "PASS: $*"; }
fail() { echo "FAIL: $*" >&2; dc ps -a >&2 || true; dc logs --tail 40 >&2 || true; exit 1; }
cleanup() {
  [[ -f "$SITE_DIR/release.env" ]] && dc down -v --remove-orphans >/dev/null 2>&1 || true
  docker run --rm -v "$work:/work" "$runner" rm -rf /work/etc /work/site >/dev/null 2>&1 || true
  rm -rf "$work"
}
[[ -n "${KEEP_STACK:-}" ]] || trap cleanup EXIT   # KEEP_STACK=1 leaves everything running for debugging

# 1. Configuration as the GitHub deploy job sends it, written by render-config.sh
#    (in a throwaway container, so no sudo is needed here).
rand() { openssl rand -base64 48 | tr -dc 'A-Za-z0-9' | cut -c1-32; }
b64url() { openssl rand 32 | basenc --base64url -w0 | tr -d '='; }
mkdir -p "$SITE_DIR/backups"
cat > "$work/deploy.conf" <<CONF
DOMAIN=lkfashionmart.invalid
BETTER_AUTH_SECRET=$(b64url)
ORDER_PII_ENCRYPTION_KEY=$(b64url)
NEXT_SERVER_ACTIONS_ENCRYPTION_KEY=$(openssl rand -base64 32)
POSTGRES_ADMIN_PASSWORD=$(rand)
POSTGRES_MIGRATOR_PASSWORD=$(rand)
POSTGRES_RUNTIME_PASSWORD=$(rand)
REDIS_PASSWORD=$(rand)
R2_ACCOUNT_ID=0123456789abcdef0123456789abcdef
R2_ACCESS_KEY_ID=dummy
R2_SECRET_ACCESS_KEY=dummy
R2_BUCKET_NAME=lkfashionmart-media
CONF
render() { docker run --rm -v "$work:/work" -v "$OPS:/ops:ro" -e ETC_DIR=/work/etc "$runner" \
  bash /ops/render-config.sh /work/deploy.conf >/dev/null; }
render
pass "render-config.sh wrote the configuration and certificates"

# 2. First release: database, migrations, application.
bash "$OPS/deploy.sh" "$(printf '0%.0s' {1..40})"
pass "first deploy"

# 3. The stack answers.
health="$(curl -fsS http://127.0.0.1:$(active_port)/api/health/ready)"
echo "$health" | grep -q '"status":"ok"' && echo "$health" | grep -q '"database":"ok"' && echo "$health" | grep -q '"redis":"ok"' \
  || fail "health check returned: $health"
pass "API, database and Redis are healthy through the storefront"
page="$(curl -fsS http://127.0.0.1:$(active_port)/)"
grep -q "LK Fashion Mart" <<<"$page" || fail "storefront did not render the store name"
pass "storefront renders"
headers="$(curl -fsSI http://127.0.0.1:$(active_port)/)"
grep -qi '^x-accel-buffering: no' <<<"$headers" || fail "streaming header missing"
pass "streaming header present"

# 4. Sign-up works (exercises Redis ACL, rate limiting, sessions, database writes).
code="$(curl -s -o /dev/null -w '%{http_code}' -H 'Origin: https://lkfashionmart.invalid' -H 'content-type: application/json' \
  -d '{"email":"smoke@example.test","password":"smoke-test-password-123","name":"Smoke"}' http://127.0.0.1:$(active_port)/api/auth/sign-up/email)"
[[ "$code" == 200 ]] || fail "sign-up returned HTTP $code"
pass "sign-up works"

# 5. Security properties.
dc exec -T postgres psql -U lkfashionmart_admin -d postgres -tAc \
  "SELECT bool_and(ssl) FROM pg_stat_ssl s JOIN pg_stat_activity a USING (pid) WHERE a.usename='lkfashionmart_runtime'" | grep -qx t \
  || fail "the API is not using TLS to PostgreSQL"
pass "API connects to PostgreSQL over verified TLS"
published="$(dc ps --format '{{.Service}} {{.Publishers}}' | grep -E 'postgres|redis|api' | grep -c '0.0.0.0' || true)"
[[ "$published" == 0 ]] || fail "a database or API port is published"
pass "only the storefront publishes a port"
[[ "$(dc exec -T web-blue id -u)" == 61002 && "$(dc exec -T api-blue id -u)" == 61001 ]] || fail "containers are not running as the expected users"
pass "containers run as unprivileged users"

# 6. Admin bootstrap.
user_id="$(dc exec -T postgres psql -U lkfashionmart_admin -d lkfashionmart_production -tAc "SELECT id FROM identity.\"user\" WHERE email='smoke@example.test'")"
dc run --rm -T migrate bootstrap-admin "$user_id" --reason "smoke test" | grep -q superadmin || fail "bootstrap-admin failed"
pass "first superadmin bootstrap works"

# SMOKE_LITE=1 (Release): skip 7-9, they run nightly in full.
if [[ "${SMOKE_LITE:-}" == 1 ]]; then echo "ALL SMOKE TESTS PASSED (lite)"; exit 0; fi

# 7. Rendering again and redeploying the same release is a safe no-op.
render
bash "$OPS/deploy.sh" "$(printf '0%.0s' {1..40})" >/dev/null
curl -fsS http://127.0.0.1:$(active_port)/api/health/ready >/dev/null || fail "unhealthy after redeploy"
pass "redeploy is idempotent"
# The redeploy must have flipped blue -> green: Nginx upstream points at the
# green port with blue as backup, and the blue slot is stopped.
[[ "$(cat "$SITE_DIR/active-slot")" == green ]] || fail "active slot did not flip to green"
grep -q 'server 127.0.0.1:3101' "$NGINX_UPSTREAM_FILE" || fail "upstream does not point at green"
grep -q 'server 127.0.0.1:3100 backup' "$NGINX_UPSTREAM_FILE" || fail "upstream has no blue backup"
grep -q 'proxy_pass http://lkfashionmart_web;' "$NGINX_SITE_FILE" || fail "site not switched to managed upstream"
dc ps --status running --format '{{.Service}}' | grep -qx web-blue \
  && fail "blue slot still running after switch" || true
pass "blue/green switch flipped Nginx and stopped the old slot"

# 8. Backup and restore into a scratch database.
bash "$OPS/backup.sh" smoke >/dev/null
dump="$(ls "$SITE_DIR"/backups/*-smoke.dump | head -n1)"
dc exec -T postgres createdb -U lkfashionmart_admin restore_check
dc exec -T postgres pg_restore -U lkfashionmart_admin -d restore_check --no-owner < "$dump"
rows="$(dc exec -T postgres psql -U lkfashionmart_admin -d restore_check -tAc "SELECT count(*) FROM identity.\"user\"")"
[[ "$rows" == 1 ]] || fail "restored database has $rows users, expected 1"
pass "backup restores into a scratch database"

# 9. Data survives a restart.
dc restart postgres redis >/dev/null
dc up -d --wait >/dev/null
rows="$(dc exec -T postgres psql -U lkfashionmart_admin -d lkfashionmart_production -tAc "SELECT count(*) FROM identity.\"user\"")"
[[ "$rows" == 1 ]] || fail "data lost after restart"
pass "data survives restarts"

echo "ALL SMOKE TESTS PASSED"
