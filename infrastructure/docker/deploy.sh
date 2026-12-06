#!/usr/bin/env bash
# Release a version that CI has published to the container registry.
# Normally started by the GitHub deploy job (through lkfashionmart-deploy).
#
#   deploy.sh <full-commit-sha> [config]   write config, pull, back up, migrate, restart, verify
#   sudo ./deploy.sh rollback              go back to the previous release
#
# Images are pinned by digest in release.env, so what runs is exactly what CI built.
# Test-only switches: DEPLOY_API_IMAGE, DEPLOY_WEB_IMAGE, ALLOW_NON_ROOT=1, SKIP_PUBLIC_CHECK=1.
set -Eeuo pipefail

OPS="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SITE_DIR="${SITE_DIR:-/srv/sites/lkfashionmart}"
ETC_DIR="${ETC_DIR:-/etc/sites/lkfashionmart}"
REGISTRY="${REGISTRY:-ghcr.io/lkfmops}"
release_env="$SITE_DIR/release.env"
previous_env="$SITE_DIR/release.env.previous"

dc() { docker compose --project-directory "$OPS" --env-file "$release_env" -f "$OPS/compose.yaml" "$@"; }
step() { current_step="$1"; echo "==> $1"; }
die() { echo "Error: $*" >&2; exit 1; }

[[ "${ALLOW_NON_ROOT:-}" == 1 || "$(id -u)" == 0 ]] || die "run as root (sudo)."
mkdir -p "$SITE_DIR"
exec 9>"$SITE_DIR/.deploy.lock"
flock -n 9 || die "another deployment is running."

current_step="starting"
swapped=false

write_release_env() {
  local tmp; tmp="$(mktemp "$SITE_DIR/.release.env.XXXXXX")"
  printf 'API_IMAGE=%s\nWEB_IMAGE=%s\nETC_DIR=%s\n' "$1" "$2" "$ETC_DIR" > "$tmp"
  chmod 0644 "$tmp"; mv -f "$tmp" "$release_env"
}

restore_previous() {
  cp -f "$previous_env" "$release_env"
  dc up -d --wait api web
}

on_error() {
  local status=$?
  echo >&2; echo "Deployment FAILED during: $current_step" >&2
  if [[ "$swapped" == true && -f "$previous_env" ]]; then
    echo "Restoring the previous release..." >&2
    if restore_previous; then
      echo "Previous release is running again. Database migrations are not reversed;" >&2
      echo "restore a backup from $SITE_DIR/backups only if the data needs it." >&2
    else
      echo "Could not restore automatically. Check: docker compose logs" >&2
    fi
  fi
  exit "$status"
}
trap on_error ERR

if [[ "${1:-}" == rollback ]]; then
  [[ -f "$previous_env" ]] || die "no previous release to roll back to."
  step "Rolling back"
  restore_previous
  echo "Rolled back. Migrations are not reversed."; exit 0
fi

commit="${1:-}"
[[ "$commit" =~ ^[0-9a-f]{40}$ ]] || die "usage: deploy.sh <full 40-character commit sha> [config] | rollback"
config="${2:-}"
registry_user=""; registry_token=""; domain=""
if [[ -n "$config" ]]; then
  step "Writing configuration from the GitHub environment"
  "$OPS/render-config.sh" "$config"
  registry_user="$(sed -n 's/^REGISTRY_USER=//p' "$config" | head -n1)"
  registry_token="$(sed -n 's/^REGISTRY_TOKEN=//p' "$config" | head -n1)"
  domain="$(sed -n 's/^DOMAIN=//p' "$config" | head -n1)"
  rm -f "$config"
fi

resolve_image() { # <service> -> registry reference pinned by digest
  local ref="$REGISTRY/lkfashionmart-$1:$commit" revision digest
  docker pull -q "$ref" >/dev/null
  revision="$(docker inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$ref")"
  [[ "$revision" == "$commit" ]] || die "$ref does not belong to commit $commit."
  digest="$(docker inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' "$ref" | grep "^$REGISTRY/lkfashionmart-$1@sha256:" | head -n1)"
  [[ -n "$digest" ]] || die "could not read the digest of $ref."
  printf '%s' "$digest"
}

step "Pulling images for $commit"
if [[ -n "$registry_token" ]]; then
  # The deploy job's short-lived GitHub token; removed again right after pulling.
  printf '%s' "$registry_token" | docker login ghcr.io -u "$registry_user" --password-stdin >/dev/null
fi
api_image="${DEPLOY_API_IMAGE:-$(resolve_image api)}"
web_image="${DEPLOY_WEB_IMAGE:-$(resolve_image web)}"
[[ -z "$registry_token" ]] || docker logout ghcr.io >/dev/null

if [[ -f "$release_env" ]]; then cp -f "$release_env" "$previous_env"; fi
write_release_env "$api_image" "$web_image"

task() { dc run --rm -T migrate "$@"; }
status_of() { # run a check task and print its last line
  local out err; err="$(mktemp)"
  if ! out="$(task "$1" 2>"$err")"; then cat "$err" >&2; rm -f "$err"; return 1; fi
  rm -f "$err"
  printf '%s' "$out" | tail -n1
}

step "Starting database and cache"
dc up -d --wait postgres redis

step "Backing up the database before changes"
"$OPS/backup.sh" pre-deploy

step "Checking order-address protection"
protect="$(status_of protect-check)"
echo "address protection: $protect"
swapped=true
if [[ "$protect" != complete ]]; then
  # Needed once, on the first release; the application must be stopped while it runs.
  step "Stopping the application for a one-time data protection step"
  dc stop web api
fi

step "Applying database migrations"
task migrate

if [[ "$protect" != complete ]]; then
  step "Protecting order addresses"
  task protect-execute
  [[ "$(status_of protect-check)" == complete ]] || die "order address protection did not complete."
fi

step "Starting the application"
dc up -d --wait api web

if [[ "${SKIP_PUBLIC_CHECK:-}" != 1 ]]; then
  step "Checking the public site"
  if [[ -n "$domain" ]]; then origin="https://$domain"; else origin="$(sed -n 's/^CLIENT_URL=//p' "$ETC_DIR/web.env" | head -n1)"; fi
  [[ -n "$origin" ]] || die "CLIENT_URL is missing from $ETC_DIR/web.env."
  for attempt in 1 2 3 4 5 6; do
    if curl -fsS --max-time 10 "$origin/api/health/ready" | grep -q '"status":"ok"'; then ok=1; break; fi
    sleep 5
  done
  [[ "${ok:-}" == 1 ]] || die "$origin did not report healthy."
fi

step "Cleaning up old images"
docker image prune -af --filter "until=720h" >/dev/null || true

trap - ERR
echo "Release $commit is live."
