"""Connection and ordered schema migrations."""
import hashlib
import os
import re
from importlib import resources

import psycopg

DSN_VARIABLE = "NUTRISCAN_PRODUCTS_DSN"
CONNECT_TIMEOUT_SECONDS = 2
_FILE_NAME = re.compile(r"(\d{4})_\w+\.sql")
_LOCK = 7_164_003          # any fixed number: two migrators started together take turns


def dsn():
    """The connection string may hold a password: it is read from the environment and never logged."""
    if value := os.environ.get(DSN_VARIABLE, "").strip():
        return value
    raise RuntimeError(f"{DSN_VARIABLE} is not set")


def connect(conninfo=None, **options):
    return psycopg.connect(conninfo or dsn(), connect_timeout=CONNECT_TIMEOUT_SECONDS, **options)


def migration_files(folder=None):
    """[(version, name, sql)] in order; numbers start at 1 and have no gap, so two branches cannot add the same step."""
    folder = folder or resources.files(__package__) / "migrations"
    files = sorted((int(m[1]), f.name, f.read_text(encoding="utf-8")) for f in folder.iterdir()
                   if (m := _FILE_NAME.fullmatch(f.name)))
    if [version for version, _, _ in files] != list(range(1, len(files) + 1)):
        raise ValueError("migration numbers must be 0001, 0002, … without gaps or repeats")
    return files


def migrate(connection, files=None):
    """Apply the steps this database has not seen, all or nothing. An applied file must never change afterwards."""
    files = migration_files() if files is None else files
    applied = []
    with connection.transaction():
        connection.execute("SELECT pg_advisory_xact_lock(%s)", (_LOCK,))
        connection.execute("CREATE SCHEMA IF NOT EXISTS products")
        connection.execute("""CREATE TABLE IF NOT EXISTS products.schema_migration (
            version integer PRIMARY KEY, name text NOT NULL, sha256 text NOT NULL,
            applied_at timestamptz NOT NULL DEFAULT now())""")
        done = dict(connection.execute("SELECT version, sha256 FROM products.schema_migration").fetchall())
        if unknown := done.keys() - {version for version, _, _ in files}:
            raise RuntimeError(f"the database is newer than this code: unknown migrations {sorted(unknown)}")
        for version, name, sql in files:
            digest = hashlib.sha256(sql.encode("utf-8")).hexdigest()
            if version in done:
                if done[version] != digest:
                    raise RuntimeError(f"{name} was changed after it had been applied; add a new migration instead")
                continue
            connection.execute(sql)
            connection.execute("INSERT INTO products.schema_migration (version, name, sha256) VALUES (%s, %s, %s)",
                               (version, name, digest))
            applied.append(name)
    return applied
