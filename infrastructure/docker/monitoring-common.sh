# Shared helpers for backup.sh, backup-freshness.sh and health-check.sh.
# Sourced, not executed. Configuration (offsite target, alert webhook) lives
# only in a root-owned env file on the server, never in this repository:
#   /etc/sites/lkfashionmart/monitoring.env   (mode 0600, see
#   docs/operations/backups-monitoring.md for the variables)

load_monitoring_env() {
  local env_file="${MONITORING_ENV_FILE:-/etc/sites/lkfashionmart/monitoring.env}"
  if [[ -r "$env_file" ]]; then
    set -a
    # shellcheck disable=SC1090
    . "$env_file"
    set +a
  fi
}

# Log an alert and, when ALERT_WEBHOOK_URL is configured on the server, POST
# it as JSON. The payload carries both "text" (Slack) and "content"
# (Discord) so either webhook type works. The URL itself is never logged.
send_alert() {
  local message="$1"
  echo "ALERT: $message" >&2
  [[ -n "${ALERT_WEBHOOK_URL:-}" ]] || return 0
  local escaped="$message"
  escaped="${escaped//\\/\\\\}"
  escaped="${escaped//\"/\\\"}"
  escaped="${escaped//$'\n'/ }"
  curl -fsS --max-time 10 \
    -H 'Content-Type: application/json' \
    -d "{\"text\":\"$escaped\",\"content\":\"$escaped\"}" \
    "$ALERT_WEBHOOK_URL" >/dev/null 2>&1 ||
    echo "ALERT: webhook delivery failed" >&2
}
