#!/usr/bin/env bash
# Uptime health check: API health, homepage and product feed must answer.
# Run every 5 minutes from cron; failures alert via ALERT_WEBHOOK_URL when
# configured. This runs on the server, so it cannot report a dead server:
# pair it with an external uptime monitor on /api/health (see
# docs/operations/backups-monitoring.md).
set -euo pipefail

OPS="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=monitoring-common.sh
. "$OPS/monitoring-common.sh"
load_monitoring_env

base_url="${HEALTH_CHECK_BASE_URL:-https://lkfashionmart.com}"
base_url="${base_url%/}"
timeout="${HEALTH_CHECK_TIMEOUT_SECONDS:-10}"
failures=()

check() { # label url [required-substring]
  local label="$1" url="$2" needle="${3:-}" body
  if ! body="$(curl -fsS --max-time "$timeout" "$url" 2>/dev/null)"; then
    failures+=("$label ($url) did not return HTTP 200")
    return
  fi
  if [[ -n "$needle" && "$body" != *"$needle"* ]]; then
    failures+=("$label ($url) response missing: $needle")
  fi
}

check "API health" "$base_url/api/health" '"status":"ok"'
check "Homepage" "$base_url/"
# Feed health "ok" is false while the Dhaka Suburban delivery estimate is
# unconfirmed, so only require the feed identity here; item-level feed
# problems are covered by the feed health report itself.
check "Product feed" \
  "$base_url/api/v1/storefront/feeds/health.json" \
  '"brand":"LK Fashion Mart"'

if ((${#failures[@]} > 0)); then
  send_alert "LKFM health check failed: ${failures[*]}"
  exit 1
fi

echo "Health OK: $base_url (API, homepage, product feed)."
