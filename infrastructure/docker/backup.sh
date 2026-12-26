#!/usr/bin/env bash
# Database backup (custom format, restorable with pg_restore). Run from cron
# every 6 hours and by deploy.sh before each release. Keeps 14 days locally.
#   backup.sh [label]
#
# Each dump is verified with pg_restore --list and checksummed (SHA-256)
# before it counts as a backup. When BACKUP_OFFSITE_RCLONE_REMOTE is set in
# the server-only monitoring env file, the dump and checksum are also copied
# offsite with rclone (S3/R2/Drive/...); credentials stay in rclone's own
# root-owned config, never in this repository. Offsite failure fails the
# backup (and alerts) unless BACKUP_OFFSITE_REQUIRED=0. A last-success
# marker is written only after every configured step passes, and
# backup-freshness.sh alerts when backups go stale.
# See docs/operations/backups-monitoring.md.
set -euo pipefail
umask 077

OPS="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=monitoring-common.sh
. "$OPS/monitoring-common.sh"
load_monitoring_env
trap 'send_alert "LKFM database backup failed on $(hostname) (label: ${1:-scheduled})"' ERR

SITE_DIR="${SITE_DIR:-/srv/sites/lkfashionmart}"
label="${1:-scheduled}"
dc() { docker compose --project-directory "$OPS" --env-file "$SITE_DIR/release.env" -f "$OPS/compose.yaml" "$@"; }

[[ -f "$SITE_DIR/release.env" ]] || { echo "No release yet; nothing to back up."; exit 0; }
db=lkfashionmart_production
exists="$(dc exec -T postgres psql -U lkfashionmart_admin -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='$db'" 2>/dev/null || true)"
[[ "$exists" == 1 ]] || { echo "Database not created yet; nothing to back up."; exit 0; }

mkdir -p "$SITE_DIR/backups"
file="$SITE_DIR/backups/${db}-$(date -u +%Y%m%dT%H%M%SZ)-${label}.dump"
dc exec -T postgres pg_dump -U lkfashionmart_admin -Fc "$db" > "$file.partial"
# A dump pg_restore cannot list is not a backup; fail before publishing it.
dc exec -T postgres pg_restore --list < "$file.partial" > /dev/null
mv "$file.partial" "$file"
(cd "$SITE_DIR/backups" && sha256sum "$(basename "$file")" > "$(basename "$file").sha256")
echo "Backup written: $file ($(du -h "$file" | cut -f1))"

offsite_status="not-configured"
if [[ -n "${BACKUP_OFFSITE_RCLONE_REMOTE:-}" ]]; then
  remote="${BACKUP_OFFSITE_RCLONE_REMOTE%/}"
  if command -v rclone >/dev/null 2>&1 &&
    rclone copyto "$file" "$remote/$(basename "$file")" &&
    rclone copyto "$file.sha256" "$remote/$(basename "$file").sha256"; then
    offsite_status="ok"
    echo "Backup copied offsite: $remote/$(basename "$file")"
  elif [[ "${BACKUP_OFFSITE_REQUIRED:-1}" == "0" ]]; then
    offsite_status="failed-optional"
    send_alert "LKFM offsite backup copy failed (optional): $(basename "$file")"
  else
    echo "Offsite backup copy failed: $remote/$(basename "$file")" >&2
    exit 1
  fi
fi

printf '%s file=%s offsite=%s\n' \
  "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$(basename "$file")" "$offsite_status" \
  > "$SITE_DIR/backups/last-success"
find "$SITE_DIR/backups" -name '*.dump' -mtime +14 -delete
find "$SITE_DIR/backups" -name '*.dump.sha256' -mtime +14 -delete
