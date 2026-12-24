#!/usr/bin/env bash
# Release a version that CI has published to the container registry.
# Normally started by the GitHub deploy job (through lkfashionmart-deploy).
#
#   deploy.sh <full-commit-sha> [config]   pull, back up, migrate, start the
#                                          idle blue/green slot, switch Nginx
#                                          to it once healthy, stop the old slot
#   sudo bash deploy.sh rollback              switch back to the previous slot
#
# Zero downtime: the live slot keeps serving while the new slot starts beside
# it on the other loopback port (blue 3100, green 3101). Nginx is switched
# with a graceful reload only after the new slot passes its health checks,
# and the old slot is stopped only after the public site checks out, so a
# failed release never takes the site down. Images are pinned by digest in
# release.env, so what runs is exactly what CI built.
# Test-only switches: DEPLOY_API_IMAGE, DEPLOY_WEB_IMAGE, ALLOW_NON_ROOT=1,
# SKIP_PUBLIC_CHECK=1, NGINX_SITE_FILE, NGINX_ENABLED_FILE,
# NGINX_UPSTREAM_FILE, NGINX_BIN, DRAIN_SECONDS.
set -Eeuo pipefail

OPS="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SITE_DIR="${SITE_DIR:-/srv/sites/lkfashionmart}"
ETC_DIR="${ETC_DIR:-/etc/sites/lkfashionmart}"
REGISTRY="${REGISTRY:-ghcr.io/lkfmops}"
release_env="$SITE_DIR/release.env"
previous_env="$SITE_DIR/release.env.previous"
active_slot_file="$SITE_DIR/active-slot"
nginx_site="${NGINX_SITE_FILE:-/etc/nginx/sites-available/lkfashionmart}"
nginx_enabled="${NGINX_ENABLED_FILE:-/etc/nginx/sites-enabled/lkfashionmart}"
nginx_upstream="${NGINX_UPSTREAM_FILE:-/etc/nginx/conf.d/lkfashionmart-upstream.conf}"
nginx_bin="${NGINX_BIN:-nginx}"
drain_seconds="${DRAIN_SECONDS:-10}"

dc() { docker compose --project-directory "$OPS" --env-file "$release_env" -f "$OPS/compose.yaml" "$@"; }
step() { current_step="$1"; echo "==> $1"; }
die() { echo "Error: $*" >&2; exit 1; }

[[ "${ALLOW_NON_ROOT:-}" == 1 || "$(id -u)" == 0 ]] || die "run as root (sudo)."
mkdir -p "$SITE_DIR"
exec 9>"$SITE_DIR/.deploy.lock"
flock -n 9 || die "another deployment is running."

current_step="starting"
active_slot=""        # slot serving traffic now: blue, green, or empty (first release)
target_slot=""        # slot being started
legacy=false          # live containers predate slots (services api/web on 3100)
nginx_touched=false   # Nginx files were modified by this run
nginx_switched=false  # Nginx was reloaded onto the target slot
app_stopped=false     # live app was stopped for the one-time protection step
committed=false       # new slot is live and verified; never roll back past here

slot_port() { [[ "$1" == green ]] && echo 3101 || echo 3100; }
other_slot() { [[ "$1" == green ]] && echo blue || echo green; }
env_value() { sed -n "s/^$2=//p" "$1" 2>/dev/null | head -n1; }

# release.env pins both slots (plus API_IMAGE/WEB_IMAGE for the migrate task),
# so starting either slot always runs a known digest.
write_release_env() { # api web api_blue web_blue api_green web_green
  local tmp; tmp="$(mktemp "$SITE_DIR/.release.env.XXXXXX")"
  printf 'API_IMAGE=%s\nWEB_IMAGE=%s\nAPI_IMAGE_BLUE=%s\nWEB_IMAGE_BLUE=%s\nAPI_IMAGE_GREEN=%s\nWEB_IMAGE_GREEN=%s\nETC_DIR=%s\n' \
    "$1" "$2" "$3" "$4" "$5" "$6" "$ETC_DIR" > "$tmp"
  chmod 0644 "$tmp"; mv -f "$tmp" "$release_env"
}

write_active_slot() {
  local tmp; tmp="$(mktemp "$SITE_DIR/.active-slot.XXXXXX")"
  printf '%s\n' "$1" > "$tmp"; chmod 0644 "$tmp"; mv -f "$tmp" "$active_slot_file"
}

slot_images() { # slot -> "api_image web_image" from release.env
  local upper; upper="$(printf '%s' "$1" | tr '[:lower:]' '[:upper:]')"
  printf '%s %s' "$(env_value "$release_env" "API_IMAGE_$upper")" \
    "$(env_value "$release_env" "WEB_IMAGE_$upper")"
}

# Work out which slot is live. A release.env without slot images is the
# pre-slot layout: services api/web serving on the blue port.
detect_active_slot() {
  if [[ -f "$active_slot_file" ]]; then
    active_slot="$(cat "$active_slot_file")"
    [[ "$active_slot" == blue || "$active_slot" == green ]] \
      || die "active-slot contains '$active_slot'; expected blue or green."
  elif [[ -f "$release_env" && -n "$(env_value "$release_env" API_IMAGE)" ]]; then
    active_slot="blue"; legacy=true
  else
    active_slot=""
  fi
}

write_upstream() { # primary_port [backup_port]
  local tmp; tmp="$(mktemp "$(dirname "$nginx_upstream")/.lkfashionmart-upstream.XXXXXX")"
  {
    echo "# Managed by lkfashionmart deploy.sh: active blue/green slot."
    echo "upstream lkfashionmart_web {"
    echo "    server 127.0.0.1:$1 max_fails=1 fail_timeout=10s;"
    if [[ -n "${2:-}" && "$2" != "$1" ]]; then
      echo "    server 127.0.0.1:$2 backup;"
    fi
    echo "}"
  } > "$tmp"
  chmod 0644 "$tmp"; mv -f "$tmp" "$nginx_upstream"
}

# Point Nginx at the target slot and reload gracefully (in-flight requests
# finish on the old workers). The old slot stays in the upstream as backup
# until it is stopped. Any failure leaves the running Nginx untouched; the
# caller restores the files from the backup taken here.
switch_nginx() { # new_port old_port
  [[ -f "$nginx_site" ]] || die "Nginx site file not found: $nginx_site"
  mkdir -p "$(dirname "$nginx_upstream")" "$SITE_DIR/nginx-backup"
  cp -f "$nginx_site" "$SITE_DIR/nginx-backup/site.previous"
  if [[ -f "$nginx_upstream" ]]; then
    cp -f "$nginx_upstream" "$SITE_DIR/nginx-backup/upstream.previous"
  else
    rm -f "$SITE_DIR/nginx-backup/upstream.previous"
  fi
  nginx_touched=true
  write_upstream "$1" "$2"
  if grep -q 'proxy_pass http://lkfashionmart_web;' "$nginx_site"; then
    : # already switched to the managed upstream
  elif grep -q 'proxy_pass http://127.0.0.1:3100;' "$nginx_site"; then
    sed -i 's|proxy_pass http://127.0.0.1:3100;|proxy_pass http://lkfashionmart_web;|' "$nginx_site"
  else
    die "unexpected proxy_pass in $nginx_site; refusing to change Nginx."
  fi
  # The enabled site must be the file just patched, or traffic would keep
  # going to the old port after the old slot stops.
  if [[ -e "$nginx_enabled" ]] \
    && ! grep -q 'proxy_pass http://lkfashionmart_web;' "$nginx_enabled"; then
    die "$nginx_enabled does not match $nginx_site; refusing to switch Nginx."
  fi
  local dump
  dump="$("$nginx_bin" -T 2>/dev/null)" || die "nginx -T failed; not switching."
  grep -q 'upstream lkfashionmart_web' <<<"$dump" \
    || die "Nginx does not include $nginx_upstream; not switching."
  grep -q 'proxy_pass http://lkfashionmart_web;' <<<"$dump" \
    || die "Nginx site does not use the managed upstream; not switching."
  "$nginx_bin" -t
  "$nginx_bin" -s reload
  nginx_switched=true
}

restore_nginx_files() {
  [[ -f "$SITE_DIR/nginx-backup/site.previous" ]] \
    && cp -f "$SITE_DIR/nginx-backup/site.previous" "$nginx_site" || true
  if [[ -f "$SITE_DIR/nginx-backup/upstream.previous" ]]; then
    cp -f "$SITE_DIR/nginx-backup/upstream.previous" "$nginx_upstream" || true
  else
    rm -f "$nginx_upstream" || true
  fi
  "$nginx_bin" -t >/dev/null 2>&1 && "$nginx_bin" -s reload >/dev/null 2>&1 || true
}

stop_slot() { dc stop "web-$1" "api-$1" >/dev/null 2>&1 || true; }

# Pre-slot containers (services api/web) from before blue/green existed.
legacy_ids() {
  docker ps -aq \
    --filter "label=com.docker.compose.project=lkfashionmart" \
    --filter "label=com.docker.compose.service=$1" 2>/dev/null || true
}
stop_legacy() {
  local ids; ids="$(legacy_ids web) $(legacy_ids api)"
  # shellcheck disable=SC2086 # ids are whitespace-separated container ids
  [[ -n "${ids// /}" ]] && docker stop $ids >/dev/null 2>&1 || true
  # shellcheck disable=SC2086
  [[ -n "${ids// /}" ]] && docker rm $ids >/dev/null 2>&1 || true
}

# Capture the body before matching: piping curl into `grep -q` lets grep
# exit on the first match and close the pipe, so curl fails with
# "(23) Failure writing output to destination" on the large homepage and
# pipefail then reports a healthy slot as failed.
url_contains() { # url needle max_time
  local body
  body="$(curl -fsS --max-time "$3" "$1")" || return 1
  grep -q "$2" <<<"$body"
}

start_slot() { # slot; waits for both health checks
  dc up -d --wait "api-$1" "web-$1"
  local port; port="$(slot_port "$1")"
  for attempt in 1 2 3 4 5 6; do
    if url_contains "http://127.0.0.1:$port/api/health/ready" '"status":"ok"' 10 \
      && url_contains "http://127.0.0.1:$port/" "LK Fashion Mart" 15; then
      return 0
    fi
    sleep 5
  done
  echo "Error: $1 slot did not report healthy on port $port." >&2
  return 1
}

on_error() {
  local status=$?
  echo >&2; echo "Deployment FAILED during: $current_step" >&2
  # Diagnostics for the release log: what is running and what the new slot said.
  dc ps -a >&2 2>/dev/null || true
  if [[ -n "$target_slot" ]]; then
    dc logs --tail 50 "api-$target_slot" "web-$target_slot" >&2 2>/dev/null || true
  fi
  if [[ "$committed" == true ]]; then
    echo "The new slot is already live and verified; leaving it serving." >&2
    exit "$status"
  fi
  if [[ "$nginx_switched" == true && -n "$active_slot" ]]; then
    echo "Switching Nginx back to the $active_slot slot..." >&2
    write_upstream "$(slot_port "$active_slot")" "$(slot_port "$target_slot")" || true
    "$nginx_bin" -t >/dev/null 2>&1 && "$nginx_bin" -s reload >/dev/null 2>&1 || true
    write_active_slot "$active_slot" || true
  elif [[ "$nginx_touched" == true ]]; then
    restore_nginx_files
  fi
  [[ -n "$target_slot" ]] && stop_slot "$target_slot"
  # Restore the pinned images from before this attempt, so the idle slot
  # remains a trustworthy rollback target.
  [[ -f "$previous_env" ]] && cp -f "$previous_env" "$release_env" || true
  if [[ "$app_stopped" == true && -n "$active_slot" ]]; then
    echo "Restarting the $active_slot slot..." >&2
    if [[ "$legacy" == true ]]; then
      local ids; ids="$(legacy_ids api) $(legacy_ids web)"
      # shellcheck disable=SC2086
      [[ -n "${ids// /}" ]] && docker start $ids >/dev/null 2>&1 || true
    else
      start_slot "$active_slot" || true
    fi
  fi
  echo "The previous release is still serving; no downtime was caused." >&2
  exit "$status"
}
trap on_error ERR

# Switch traffic to a slot that is already pinned in release.env, then stop
# the slot that was serving. Shared by deploy and rollback.
activate_slot() { # target_slot
  target_slot="$1"
  step "Starting the $target_slot slot"
  start_slot "$target_slot" || die "$target_slot slot failed its health checks; not switching Nginx."
  step "Switching Nginx to the $target_slot slot (port $(slot_port "$target_slot"))"
  switch_nginx "$(slot_port "$target_slot")" \
    "$([[ -n "$active_slot" ]] && slot_port "$active_slot")"
  write_active_slot "$target_slot"
}

finish_activation() {
  committed=true
  if [[ -n "$active_slot" && "$active_slot" != "$target_slot" ]]; then
    step "Draining and stopping the $active_slot slot"
    sleep "$drain_seconds"
    if [[ "$legacy" == true ]]; then stop_legacy; else stop_slot "$active_slot"; fi
  fi
}

if [[ "${1:-}" == rollback ]]; then
  [[ -f "$release_env" ]] || die "no release to roll back from."
  detect_active_slot
  [[ -n "$active_slot" && "$legacy" == false ]] \
    || die "no previous slot to roll back to."
  target_slot="$(other_slot "$active_slot")"
  read -r rb_api rb_web <<<"$(slot_images "$target_slot")"
  [[ -n "$rb_api" && -n "$rb_web" ]] \
    || die "no pinned images for the $target_slot slot."
  step "Rolling back to the $target_slot slot"
  activate_slot "$target_slot"
  finish_activation
  trap - ERR
  echo "Rolled back to the $target_slot slot. Migrations are not reversed."
  exit 0
fi

commit="${1:-}"
[[ "$commit" =~ ^[0-9a-f]{40}$ ]] || die "usage: deploy.sh <full 40-character commit sha> [config] | rollback"
config="${2:-}"
registry_user=""; registry_token=""; domain=""
if [[ -n "$config" ]]; then
  step "Writing configuration from the GitHub environment"
  bash "$OPS/render-config.sh" "$config"
  registry_user="$(sed -n 's/^REGISTRY_USER=//p' "$config" | head -n1)"
  registry_token="$(sed -n 's/^REGISTRY_TOKEN=//p' "$config" | head -n1)"
  domain="$(sed -n 's/^DOMAIN=//p' "$config" | head -n1)"
  rm -f "$config"
fi

detect_active_slot
if [[ -n "$active_slot" ]]; then target_slot="$(other_slot "$active_slot")"; else target_slot="blue"; fi
echo "Active slot: ${active_slot:-none}; deploying to: $target_slot"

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

# Pin the new images to the idle slot; the live slot keeps its pinned images.
old_api=""; old_web=""
if [[ "$legacy" == true ]]; then
  old_api="$(env_value "$release_env" API_IMAGE)"
  old_web="$(env_value "$release_env" WEB_IMAGE)"
elif [[ -n "$active_slot" ]]; then
  read -r old_api old_web <<<"$(slot_images "$active_slot")"
fi
[[ -n "$old_api" ]] || old_api="$api_image"
[[ -n "$old_web" ]] || old_web="$web_image"
[[ -f "$release_env" ]] && cp -f "$release_env" "$previous_env" || rm -f "$previous_env"
if [[ "$target_slot" == blue ]]; then
  write_release_env "$api_image" "$web_image" "$api_image" "$web_image" "$old_api" "$old_web"
else
  write_release_env "$api_image" "$web_image" "$old_api" "$old_web" "$api_image" "$web_image"
fi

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
bash "$OPS/backup.sh" pre-deploy

step "Checking order-address protection"
protect="$(status_of protect-check)"
echo "address protection: $protect"
if [[ "$protect" != complete ]]; then
  # Needed once, on the first release; the application must be stopped while it runs.
  step "Stopping the application for a one-time data protection step"
  app_stopped=true
  stop_slot blue; stop_slot green; stop_legacy
fi

step "Applying database migrations"
task migrate

if [[ "$protect" != complete ]]; then
  step "Protecting order addresses"
  task protect-execute
  [[ "$(status_of protect-check)" == complete ]] || die "order address protection did not complete."
fi

# The live slot has served throughout; now start the new slot beside it and
# switch Nginx only once it is healthy.
activate_slot "$target_slot"

if [[ "${SKIP_PUBLIC_CHECK:-}" != 1 ]]; then
  step "Checking the public site"
  if [[ -n "$domain" ]]; then origin="https://$domain"; else origin="$(sed -n 's/^CLIENT_URL=//p' "$ETC_DIR/web.env" | head -n1)"; fi
  [[ -n "$origin" ]] || die "CLIENT_URL is missing from $ETC_DIR/web.env."
  ok=""
  for attempt in 1 2 3 4 5 6; do
    if url_contains "$origin/api/health/ready" '"status":"ok"' 10; then ok=1; break; fi
    sleep 5
  done
  [[ "$ok" == 1 ]] || die "$origin did not report healthy."
fi

finish_activation

step "Cleaning up old images"
docker image prune -af --filter "until=720h" >/dev/null || true

trap - ERR
echo "Release $commit is live on the $target_slot slot."
