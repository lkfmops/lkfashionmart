#!/usr/bin/env bash
# Backup freshness alert: fail (and alert) when the newest database backup
# is missing, older than BACKUP_MAX_AGE_HOURS (default 8; backups run every
# 6 hours), lacks/fails its SHA-256 checksum, or was not copied offsite
# (last-success must name it with offsite=ok). Run hourly from cron; see
# docs/operations/backups-monitoring.md.
set -euo pipefail
umask 077

OPS="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=monitoring-common.sh
. "$OPS/monitoring-common.sh"
load_monitoring_env

SITE_DIR="${SITE_DIR:-/srv/sites/lkfashionmart}"
BACKUP_DIR="$SITE_DIR/backups"
max_age_hours="${BACKUP_MAX_AGE_HOURS:-8}"
[[ "$max_age_hours" =~ ^[0-9]+$ ]] || {
  echo "BACKUP_MAX_AGE_HOURS must be a whole number of hours." >&2
  exit 2
}

newest="$(
  find "$BACKUP_DIR" -maxdepth 1 -name '*.dump' -printf '%T@ %p\n' 2>/dev/null |
    sort -nr | head -n 1 | cut -d' ' -f2-
)"
if [[ -z "$newest" ]]; then
  send_alert "LKFM backup freshness: no database backup found in $BACKUP_DIR"
  exit 1
fi

now="$(date +%s)"
modified="$(stat -c %Y "$newest")"
age_hours=$(((now - modified) / 3600))
if ((age_hours >= max_age_hours)); then
  send_alert "LKFM backup freshness: newest backup $(basename "$newest") is ${age_hours}h old (limit ${max_age_hours}h)"
  exit 1
fi

if [[ ! -f "$newest.sha256" ]]; then
  send_alert "LKFM backup freshness: checksum missing for $(basename "$newest")"
  exit 1
fi
if ! (cd "$BACKUP_DIR" && sha256sum -c "$(basename "$newest").sha256" >/dev/null); then
  send_alert "LKFM backup freshness: checksum mismatch for $(basename "$newest")"
  exit 1
fi

# A same-disk backup is not disaster recovery: only pass when the marker
# written by backup.sh proves this exact dump was copied offsite.
marker="$BACKUP_DIR/last-success"
if [[ ! -f "$marker" ]] ||
  ! grep -Fq "file=$(basename "$newest") offsite=ok" "$marker"; then
  send_alert "LKFM backup freshness: newest backup $(basename "$newest") has no offsite=ok marker; configure offsite copy (docs/operations/backups-monitoring.md)"
  exit 1
fi

echo "Backup fresh and offsite: $(basename "$newest") (${age_hours}h old, limit ${max_age_hours}h)."
