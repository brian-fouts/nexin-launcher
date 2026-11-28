#!/bin/sh
# Runs once, when Postgres initialises an empty data directory: the checkers game gets its own user and database.
set -eu
psql -v ON_ERROR_STOP=1 -v pw="$CHECKERS_DB_PASSWORD" --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
CREATE USER checkers PASSWORD :'pw';
CREATE DATABASE checkers OWNER checkers;
REVOKE ALL ON DATABASE checkers FROM PUBLIC;
SQL
