#!/bin/sh
# One-off tasks run in the API image by `deploy.sh` (never started as a service).
set -eu
cd /app/api
export NODE_ENV=production
RELEASE_ARTIFACT_ID="$(node -p "require('/app/release-manifest.json').commit")-$(cat /app/.artifact-sha256)"
export RELEASE_ARTIFACT_ID
migration=/run/secrets/migration_env
runtime=/run/secrets/runtime_env

case "${1:-}" in
  migrate)          exec node --env-file="$migration" scripts/migrate-production.mjs ;;
  protect-check)    exec node --env-file="$migration" scripts/protect-order-address-snapshots.mjs --check ;;
  protect-execute)  exec node --env-file="$runtime" --env-file="$migration" scripts/protect-order-address-snapshots.mjs --execute ;;
  bootstrap-admin)  shift; exec node --env-file="$runtime" dist/platform/authorization/bootstrap-superadmin.js "$@" ;;
  *) echo "Usage: migrate.sh migrate|protect-check|protect-execute|bootstrap-admin <id> --reason <text>" >&2; exit 2 ;;
esac
