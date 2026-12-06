#!/usr/bin/env bash
# Database backup (custom format, restorable with pg_restore). Run from cron every
# 6 hours and by deploy.sh before each release. Keeps 14 days.
#   backup.sh [label]
set -euo pipefail
umask 077

OPS="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SITE_DIR="${SITE_DIR:-/srv/sites/lkfashionmart}"
label="${1:-scheduled}"
dc() { docker compose --project-directory "$OPS" --env-file "$SITE_DIR/release.env" -f "$OPS/compose.yaml" "$@"; }

[[ -f "$SITE_DIR/release.env" ]] || { echo "No release yet; nothing to back up."; exit 0; }
db=lkfashionmart_production
exists="$(dc exec -T postgres psql -U lkfashionmart_admin -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='$db'" 2>/dev/null || true)"
[[ "$exists" == 1 ]] || { echo "Database not created yet; nothing to back up."; exit 0; }

file="$SITE_DIR/backups/${db}-$(date -u +%Y%m%dT%H%M%SZ)-${label}.dump"
dc exec -T postgres pg_dump -U lkfashionmart_admin -Fc "$db" > "$file.partial"
mv "$file.partial" "$file"
echo "Backup written: $file ($(du -h "$file" | cut -f1))"
find "$SITE_DIR/backups" -name '*.dump' -mtime +14 -delete
