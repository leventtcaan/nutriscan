"""A throwaway PostgreSQL for tests. Each call gives a fresh, empty database.

CI sets NUTRISCAN_TEST_PG_DSN to a PostgreSQL service. Without it a cluster is created with initdb in a temporary folder,
on a free port, and removed when the test run ends. Neither available: the tests are skipped (never in CI)."""
import atexit
import functools
import itertools
import os
import pathlib
import shutil
import socket
import subprocess
import tempfile
import unittest

try:
    import psycopg
except ImportError:
    psycopg = None

_BIN_FOLDERS = ("/opt/homebrew/opt/postgresql@18/bin", "/usr/local/opt/postgresql@18/bin")
_numbers = itertools.count(1)


def _binaries():
    found = os.environ.get("NUTRISCAN_TEST_PG_BIN") or (shutil.which("initdb") and pathlib.Path(shutil.which("initdb")).parent)
    return next((pathlib.Path(f) for f in (found, *_BIN_FOLDERS) if f and pathlib.Path(f, "initdb").is_file()), None)


@functools.cache
def _server():
    if psycopg is None:
        return None
    if dsn := os.environ.get("NUTRISCAN_TEST_PG_DSN"):
        return dsn
    if (binaries := _binaries()) is None:
        return None
    folder = pathlib.Path(tempfile.mkdtemp(prefix="nutriscan-pg-"))
    atexit.register(shutil.rmtree, folder, ignore_errors=True)
    subprocess.run([binaries / "initdb", "-D", folder / "data", "-U", "test", "-A", "trust", "-E", "UTF8", "--locale=C",
                    "--no-sync"], check=True, capture_output=True)
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    options = f"-p {port} -c listen_addresses=127.0.0.1 -c unix_socket_directories='' -c fsync=off"
    control = [binaries / "pg_ctl", "-D", folder / "data", "-w"]
    subprocess.run([*control, "-l", folder / "log", "-o", options, "start"], check=True, capture_output=True,
                   env={**os.environ, "LC_ALL": "C"})            # macOS: the server does not start without a valid locale
    atexit.register(subprocess.run, [*control, "-m", "immediate", "stop"], capture_output=True)      # runs before rmtree
    return f"host=127.0.0.1 port={port} user=test dbname=postgres"


def fresh_database(test_case):
    """DSN of a new empty database, dropped after the test (or test class)."""
    if (server := _server()) is None:
        raise unittest.SkipTest("PostgreSQL or the products extra is not installed")
    name = f"nutriscan_test_{os.getpid()}_{next(_numbers)}"
    with psycopg.connect(server, autocommit=True) as admin:
        admin.execute(f"CREATE DATABASE {name}")

    def drop():
        with psycopg.connect(server, autocommit=True) as admin:
            admin.execute(f"DROP DATABASE IF EXISTS {name} WITH (FORCE)")
    getattr(test_case, "addClassCleanup" if isinstance(test_case, type) else "addCleanup")(drop)
    return psycopg.conninfo.make_conninfo(server, dbname=name)
