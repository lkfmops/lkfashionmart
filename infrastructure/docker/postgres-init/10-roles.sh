#!/bin/bash
# Runs once, when the database volume is first created (official image behaviour).
# The container superuser is only for setup and backups. The application uses two
# unprivileged roles: a migrator that owns the database and a restricted runtime role.
set -euo pipefail

migrator_password="$(cat /run/secrets/pg_migrator_password)"
runtime_password="$(cat /run/secrets/pg_runtime_password)"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  -v migrator_password="$migrator_password" -v runtime_password="$runtime_password" <<'SQL'
CREATE ROLE lkfashionmart_migrator LOGIN PASSWORD :'migrator_password';
CREATE ROLE lkfashionmart_runtime LOGIN PASSWORD :'runtime_password';
CREATE DATABASE lkfashionmart_production OWNER lkfashionmart_migrator;
REVOKE ALL ON DATABASE lkfashionmart_production FROM PUBLIC;
GRANT CONNECT ON DATABASE lkfashionmart_production TO lkfashionmart_runtime;
SQL
