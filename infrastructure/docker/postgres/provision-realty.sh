#!/usr/bin/env bash
# Run inside PostgreSQL for both a new volume and an existing foundation volume.
# Creates missing ownership only; never rotates an existing role's password.
set -euo pipefail
: "${REALTY_DB_PASSWORD:?Missing Realty database secret}"

psql --username "$POSTGRES_USER" --dbname postgres --set ON_ERROR_STOP=1 \
  --set realty_password="$REALTY_DB_PASSWORD" <<'SQL'
SELECT format('CREATE ROLE realty_core LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION', :'realty_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'realty_core') \gexec
SELECT 'CREATE DATABASE realty_core OWNER realty_core'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'realty_core') \gexec
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_database d JOIN pg_roles r ON d.datdba = r.oid
    WHERE d.datname = 'realty_core' AND r.rolname = 'realty_core'
      AND NOT r.rolsuper AND NOT r.rolcreatedb AND NOT r.rolcreaterole
  ) THEN
    RAISE EXCEPTION 'Unexpected Realty database ownership or elevated role';
  END IF;
END
$$;
REVOKE ALL ON DATABASE realty_core FROM PUBLIC;
GRANT CONNECT ON DATABASE realty_core TO realty_core;
SQL

psql --username "$POSTGRES_USER" --dbname realty_core --set ON_ERROR_STOP=1 <<'SQL'
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT ALL ON SCHEMA public TO realty_core;
SQL
