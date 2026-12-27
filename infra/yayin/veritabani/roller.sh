#!/bin/sh
# Runs when the database is created, and again on every ./kur.sh, so new passwords in .env take effect.
#   postgres         administers the server; used by nobody else
#   nutriscan_sahip  owns the tables; used only for migrations and loading
#   nutriscan_okur   the service; can read, cannot write, create or drop anything
set -eu
psql -v ON_ERROR_STOP=1 -U postgres -d "$POSTGRES_DB" -v sahip="$VT_SAHIP_PAROLASI" -v okur="$VT_OKUMA_PAROLASI" -v vt="$POSTGRES_DB" <<'SQL'
SELECT format('CREATE ROLE %I LOGIN', name) FROM unnest(ARRAY['nutriscan_sahip', 'nutriscan_okur']) AS name
 WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = name) \gexec
SET log_statement = 'none';
SET log_min_error_statement = 'panic';
ALTER ROLE nutriscan_sahip PASSWORD :'sahip';
ALTER ROLE nutriscan_okur PASSWORD :'okur' CONNECTION LIMIT 40;
ALTER ROLE nutriscan_okur SET default_transaction_read_only = on;
ALTER ROLE nutriscan_okur SET statement_timeout = '5s';
REVOKE ALL ON DATABASE :"vt" FROM PUBLIC;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT CONNECT, CREATE ON DATABASE :"vt" TO nutriscan_sahip;
GRANT CONNECT ON DATABASE :"vt" TO nutriscan_okur;
CREATE SCHEMA IF NOT EXISTS products AUTHORIZATION nutriscan_sahip;
GRANT USAGE ON SCHEMA products TO nutriscan_okur;
ALTER DEFAULT PRIVILEGES FOR ROLE nutriscan_sahip IN SCHEMA products GRANT SELECT ON TABLES TO nutriscan_okur;
SQL
