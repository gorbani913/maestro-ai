#!/usr/bin/env bash
set -euo pipefail

psql --username "$POSTGRES_USER" --dbname postgres --set ON_ERROR_STOP=1 \
  --set mortgage_password="$MORTGAGE_DB_PASSWORD" \
  --set integrations_password="$INTEGRATIONS_DB_PASSWORD" \
  --set ai_password="$AI_DB_PASSWORD" <<'SQL'
SELECT format('CREATE ROLE mortgage_core LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION', :'mortgage_password') \gexec
SELECT format('CREATE ROLE integrations LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION', :'integrations_password') \gexec
SELECT format('CREATE ROLE ai_agents LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION', :'ai_password') \gexec
CREATE DATABASE mortgage_core OWNER mortgage_core;
CREATE DATABASE integrations OWNER integrations;
CREATE DATABASE ai_agents OWNER ai_agents;
REVOKE CONNECT ON DATABASE postgres, template1 FROM PUBLIC;
REVOKE ALL ON DATABASE mortgage_core, integrations, ai_agents FROM PUBLIC;
GRANT CONNECT ON DATABASE mortgage_core TO mortgage_core;
GRANT CONNECT ON DATABASE integrations TO integrations;
GRANT CONNECT ON DATABASE ai_agents TO ai_agents;
SQL

for database_name in mortgage_core integrations ai_agents; do
  psql --username "$POSTGRES_USER" --dbname "$database_name" --set ON_ERROR_STOP=1 --set owner="$database_name" <<'SQL'
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT ALL ON SCHEMA public TO :"owner";
SQL
done

bash /opt/maestro/provision-realty.sh
