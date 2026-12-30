#!/usr/bin/env bash
# Breaks deploy.sh at each stage and checks which release visitors still get.
# Docker, curl and Nginx are small stand-ins, so it needs no images, takes
# seconds, and runs on every pull request. smoke-test.sh covers the real ones.
#   infrastructure/docker/deploy-test.sh
set -Eeuo pipefail

source_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bin" "$work/ops"
# Git on Windows may check the script out with CRLF line endings.
tr -d '\r' < "$source_dir/deploy.sh" > "$work/ops/deploy.sh"

export STATE="$work/state" OPS="$work/ops"
export SITE_DIR="$work/site" ETC_DIR="$work/etc" ALLOW_NON_ROOT=1 DRAIN_SECONDS=0
export NGINX_SITE_FILE="$work/nginx/site" NGINX_ENABLED_FILE="$work/nginx/enabled"
export NGINX_UPSTREAM_FILE="$work/nginx/upstream.conf" NGINX_BIN="$work/bin/nginx"
export PATH="$work/bin:$PATH"

# --- Stand-ins. $STATE/broken/<name> makes a stage fail; $STATE/up/<service>
# --- exists while a container runs; $STATE/loaded is what Nginx has loaded;
# --- $STATE/images/<id> is an image on the server, "in-use" while a container
# --- needs it. Images named old-* fill the disk.
cat > "$work/bin/docker" <<'STUB'
#!/usr/bin/env bash
broken() { [[ -e "$STATE/broken/$1" ]]; }
if [[ "$1" == compose ]]; then
  shift
  while [[ "$1" == --* || "$1" == -f ]]; do shift 2; done
  command="$1"; shift
  case "$command" in
    up)
      for service in "$@"; do
        [[ "$service" == -* ]] && continue
        broken "start-${service#*-}" && exit 1
        touch "$STATE/up/$service"
      done ;;
    stop) for service in "$@"; do rm -f "$STATE/up/$service"; done ;;
    run)
      case "$*" in
        *protect-check) broken protect && echo pending || echo complete ;;
        *protect-execute) ! broken protect ;;
        *migrate\ migrate) ! broken migrate ;;
      esac ;;
  esac
  exit
fi
image_id() { basename "${1/@sha256:/-}"; }
if [[ "$1" == image ]]; then
  case "$2" in
    ls) ls "$STATE/images" | grep -e "$(basename "${!#}")" -e '^[a-z]*$' ;;
    inspect) id="$(image_id "${!#}")"; [[ -e "$STATE/images/$id" ]] && echo "$id" ;;
    rm) ! grep -q in-use "$STATE/images/${!#}" && rm "$STATE/images/${!#}" ;;
  esac
  exit
fi
case "$1" in
  pull)
    broken pull && exit 1
    [[ "$(df | awk 'END { print $4 }')" -gt 1000 ]] || { echo "no space left on device" >&2; exit 1; }
    name="$(basename "${!#}")"; touch "$STATE/images/${name%%:*}-${name##*:}" ;;
  inspect)
    case "$*" in
      *revision*) echo "${!#}" | sed 's/.*://' ;;
      *) echo "${!#}" | sed "s/:.*/@sha256:$(basename "$(cat "$STATE/commit")")/" ;;
    esac ;;
esac
STUB
cat > "$work/bin/df" <<'STUB'
#!/usr/bin/env bash
free=9000000
[[ -e "$STATE/broken/disk" ]] && free=900
ls "$STATE/images" | grep -q old- && free=900
printf 'Filesystem 1024-blocks Used Available Capacity Mounted on\n/dev/big 1 1 99000000 1%% /big\n/dev/disk 1 1 %s 99%% /\n' "$free"
STUB
cat > "$work/bin/nginx" <<'STUB'
#!/usr/bin/env bash
case "$*" in
  -T) [[ ! -e "$STATE/broken/nginx" ]] && cat "$NGINX_SITE_FILE" "$NGINX_UPSTREAM_FILE" ;;
  "-s reload")
    # For the dropped connection: wait until the log reader has really gone.
    if [[ -e "$STATE/await-disconnect" ]]; then
      for _ in $(seq 1 200); do [[ -e "$STATE/disconnected" ]] && break; command -p sleep 0.05; done
    fi
    sed -n 's/^ *server 127.0.0.1:\([0-9]*\) max_fails.*/\1/p' "$NGINX_UPSTREAM_FILE" > "$STATE/loaded" ;;
esac
STUB
cat > "$work/bin/curl" <<'STUB'
#!/usr/bin/env bash
url="${!#}"
case "$url" in
  http://127.0.0.1:3100/*) slot=blue ;;
  http://127.0.0.1:3101/*) slot=green ;;
  *)
    # A public request goes wherever Nginx currently points.
    [[ "$(cat "$STATE/loaded")" == 3101 ]] && slot=green || slot=blue
    [[ -e "$STATE/terminate" ]] && kill -TERM "$(cat "$STATE/pid")"
    [[ -e "$STATE/broken/public-$slot" ]] && exit 22 ;;
esac
[[ -e "$STATE/up/web-$slot" && -e "$STATE/up/api-$slot" ]] || exit 7
echo '{"status":"ok"} LK Fashion Mart'
STUB
cat > "$work/bin/sleep" <<'STUB'
#!/usr/bin/env bash
[[ -e "$STATE/terminate-draining" ]] && kill -TERM "$(cat "$STATE/pid")"
exit 0
STUB
printf '#!/usr/bin/env bash\n[[ ! -e "$STATE/broken/lock" ]]\n' > "$work/bin/flock"
printf '#!/usr/bin/env bash\n[[ ! -e "$STATE/broken/backup" ]]\n' > "$OPS/backup.sh"
printf '#!/usr/bin/env bash\n[[ ! -e "$STATE/broken/config" ]]\n' > "$OPS/render-config.sh"
chmod +x "$work/bin/"*

# --- Helpers
old_commit="$(printf 'a%.0s' {1..40})"; new_commit="$(printf 'b%.0s' {1..40})"
failures=0
check() { # description command...
  local description="$1"; shift
  if "$@"; then return; fi
  echo "FAIL: $case_name: $description" >&2; failures=$((failures + 1))
  sed 's/^/    | /' "$work/log" >&2
}
serving() { # the slot a visitor reaches, or "down"
  local slot=blue
  [[ "$(cat "$STATE/loaded")" == 3101 ]] && slot=green
  [[ -e "$STATE/up/web-$slot" && -e "$STATE/up/api-$slot" ]] && echo "$slot" || echo down
}
is_serving() { [[ "$(serving)" == "$1" ]]; }
is_stopped() { [[ ! -e "$STATE/up/web-$1" && ! -e "$STATE/up/api-$1" ]]; }
is_recorded() { [[ "$(cat "$SITE_DIR/active-slot")" == "$1" ]]; }
unchanged() { cmp -s "$1" "$2"; }
failed() { [[ "$status" != 0 ]]; }
logged() { grep -q "$1" "$work/log"; }
images() { ls "$STATE/images" | xargs; }
have_images() { [[ "$(images)" == "$1" ]]; }

deploy() { # arguments for deploy.sh; sets $status
  printf '%s\n' "${1:-}" > "$STATE/commit"
  status=0
  # exec keeps the process id, so a stand-in can signal deploy.sh itself.
  bash -c 'echo $$ > "$STATE/pid"; exec bash "$OPS/deploy.sh" "$@"' _ "$@" > "$work/log" 2>&1 || status=$?
}

# Two good releases behind us: blue is live, green is the stopped older one,
# and release.env.previous describes the pins from before the latest release.
start_case() {
  case_name="$1"
  rm -rf "$STATE" "$SITE_DIR" "$ETC_DIR" "$work/nginx"
  mkdir -p "$STATE/up" "$STATE/broken" "$STATE/images" "$SITE_DIR" "$ETC_DIR" "$work/nginx"
  echo "CLIENT_URL=https://shop.test" > "$ETC_DIR/web.env"
  echo 'server { location / { proxy_pass http://lkfashionmart_web; } }' > "$NGINX_SITE_FILE"
  cp "$NGINX_SITE_FILE" "$NGINX_ENABLED_FILE"
  printf 'upstream lkfashionmart_web {\n    server 127.0.0.1:3100 max_fails=1 fail_timeout=10s;\n    server 127.0.0.1:3101 backup;\n}\n' > "$NGINX_UPSTREAM_FILE"
  echo 3100 > "$STATE/loaded"; echo blue > "$SITE_DIR/active-slot"
  touch "$STATE/up/web-blue" "$STATE/up/api-blue"
  echo in-use > "$STATE/images/live"; touch "$STATE/images/older"
  pins live live older older > "$SITE_DIR/release.env"
  pins oldest oldest older older > "$SITE_DIR/release.env.previous"
  cp "$SITE_DIR/release.env" "$work/pins-before"
  cp "$NGINX_SITE_FILE" "$work/site-before"; cp "$NGINX_UPSTREAM_FILE" "$work/upstream-before"
}
pins() { # api_blue web_blue api_green web_green
  printf 'API_IMAGE=%s\nWEB_IMAGE=%s\nAPI_IMAGE_BLUE=%s\nWEB_IMAGE_BLUE=%s\nAPI_IMAGE_GREEN=%s\nWEB_IMAGE_GREEN=%s\nETC_DIR=%s\n' \
    "$1" "$2" "$1" "$2" "$3" "$4" "$ETC_DIR"
}
# What every failed release must leave behind.
check_old_release_kept() {
  check "deploy.sh reports the failure" failed
  check "visitors still get the old release (got: $(serving))" is_serving blue
  check "the old release is still recorded as live" is_recorded blue
  check "the failed release is stopped" is_stopped green
  check "the recorded image versions are unchanged" unchanged "$SITE_DIR/release.env" "$work/pins-before"
  check "the live and rollback images are kept (got: $(images))" test -e "$STATE/images/live" -a -e "$STATE/images/older"
}

# --- Cases
start_case "a good release"
deploy "$new_commit"
check "deploy.sh succeeds" test "$status" = 0
check "visitors get the new release" is_serving green
check "the new release is recorded as live" is_recorded green
check "the old release is stopped" is_stopped blue
check "the old release stays pinned for a rollback" grep -q '^API_IMAGE_BLUE=live$' "$SITE_DIR/release.env"

check "only the new and previous images are left (got: $(images))" \
  have_images "live lkfashionmart-api-$new_commit lkfashionmart-web-$new_commit"

start_case "old images fill the disk"
for name in api web; do touch "$STATE/images/old-lkfashionmart-$name-"{1..3}; done
touch "$STATE/images/other-site"; deploy "$new_commit"
check "deploy.sh succeeds" test "$status" = 0
check "visitors get the new release" is_serving green
check "images of other sites are left alone" test -e "$STATE/images/other-site"

start_case "the download fails after old images were cleared"
touch "$STATE/images/old-lkfashionmart-api-1" "$STATE/broken/pull"; deploy "$new_commit"
check_old_release_kept
check "only the live and rollback images are left (got: $(images))" have_images "live older"

start_case "a container still uses an old image"
echo in-use > "$STATE/images/stopped-lkfashionmart-api-1"; deploy "$new_commit"
check "deploy.sh succeeds" test "$status" = 0
check "the image is kept" test -e "$STATE/images/stopped-lkfashionmart-api-1"

start_case "something else fills the disk"
touch "$STATE/broken/disk"; deploy "$new_commit"
check_old_release_kept
check "the log says the disk is too full" logged "not enough free disk space"
check "nothing was downloaded (got: $(images))" have_images "live older"

start_case "the public site check fails"
touch "$STATE/broken/public-green"; deploy "$new_commit"
check_old_release_kept
check "the log says the old release answers" logged "previous release is still serving"

start_case "the public address is not configured"
: > "$ETC_DIR/web.env"; deploy "$new_commit"
check_old_release_kept

start_case "the new release never becomes healthy"
touch "$STATE/broken/start-green"; deploy "$new_commit"
check_old_release_kept

start_case "Nginx refuses the new configuration"
touch "$STATE/broken/nginx"; deploy "$new_commit"
check_old_release_kept
check "the Nginx upstream file is restored" unchanged "$NGINX_UPSTREAM_FILE" "$work/upstream-before"

start_case "the Nginx site file is not the expected one"
echo 'server { location / { proxy_pass http://127.0.0.1:9999; } }' > "$NGINX_SITE_FILE"
cp "$NGINX_SITE_FILE" "$work/site-before"; deploy "$new_commit"
check_old_release_kept
check "the Nginx site file is restored" unchanged "$NGINX_SITE_FILE" "$work/site-before"
check "the Nginx upstream file is restored" unchanged "$NGINX_UPSTREAM_FILE" "$work/upstream-before"

for stage in pull backup migrate; do
  start_case "the $stage step fails"
  touch "$STATE/broken/$stage"; deploy "$new_commit"
  check_old_release_kept
done

start_case "the settings cannot be written"
touch "$STATE/broken/config"; echo "SECRET=value" > "$work/config"
deploy "$new_commit" "$work/config"
check_old_release_kept
check "the file with the secrets is deleted" test ! -e "$work/config"

start_case "the deploy is terminated during the public check"
touch "$STATE/terminate"; deploy "$new_commit"
check_old_release_kept

start_case "the one-time data protection fails with the shop stopped"
touch "$STATE/broken/protect"; deploy "$new_commit"
check_old_release_kept

start_case "the deploy is terminated after the new release is verified"
touch "$STATE/terminate-draining"; deploy "$new_commit"
check "deploy.sh reports the failure" failed
check "visitors keep the new release" is_serving green
check "the new release is recorded as live" is_recorded green
check "the new release stays pinned" grep -q '^API_IMAGE_GREEN=.*@sha256:' "$SITE_DIR/release.env"

start_case "another deploy is running"
touch "$STATE/broken/lock" "$STATE/up/web-green" "$STATE/up/api-green"
echo "SECRET=value" > "$work/config"; deploy "$new_commit" "$work/config"
check "deploy.sh reports the failure" failed
check "the other deploy's new slot keeps running" test -e "$STATE/up/web-green"
check "the recorded image versions are unchanged" unchanged "$SITE_DIR/release.env" "$work/pins-before"
check "the file with the secrets is deleted" test ! -e "$work/config"

start_case "the very first release fails its public check"
rm "$SITE_DIR/active-slot" "$SITE_DIR"/release.env* "$STATE/up/"* "$NGINX_UPSTREAM_FILE"
echo 'server { location / { proxy_pass http://127.0.0.1:3100; } }' > "$NGINX_SITE_FILE"
cp "$NGINX_SITE_FILE" "$work/site-before"; rm "$NGINX_ENABLED_FILE"
touch "$STATE/broken/public-blue"; deploy "$new_commit"
check "deploy.sh reports the failure" failed
check "the failed release is stopped" is_stopped blue
check "no release is recorded as live" test ! -e "$SITE_DIR/active-slot"
check "the Nginx site file is restored" unchanged "$NGINX_SITE_FILE" "$work/site-before"
check "the log does not claim an earlier release" logged "No earlier release was serving"

start_case "the connection drops after Nginx switched"
touch "$STATE/await-disconnect"; printf '%s\n' "$new_commit" > "$STATE/commit"
set +e
bash "$OPS/deploy.sh" "$new_commit" 2>&1 \
  | { sed '/Switching Nginx to/q' > "$work/log"; exec <&-; touch "$STATE/disconnected"; }
status="${PIPESTATUS[0]}"
set -e
check_old_release_kept

start_case "a manual rollback fails its health check"
touch "$STATE/broken/start-green"; deploy rollback
check_old_release_kept

start_case "a manual rollback"
deploy rollback
check "deploy.sh succeeds" test "$status" = 0
check "visitors get the older release" is_serving green
check "the recorded image versions are unchanged" unchanged "$SITE_DIR/release.env" "$work/pins-before"

start_case "a wrong command"
deploy not-a-commit
check "deploy.sh reports the failure" failed
check "visitors still get the old release" is_serving blue
check "the recorded image versions are unchanged" unchanged "$SITE_DIR/release.env" "$work/pins-before"

if [[ "$failures" != 0 ]]; then echo "$failures deploy checks failed" >&2; exit 1; fi
echo "ALL DEPLOY FAILURE TESTS PASSED"
