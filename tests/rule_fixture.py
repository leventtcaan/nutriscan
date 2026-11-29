"""A fixed rule table for engine, API and validator tests.

The product table data/kurallar/kurallar.csv is owned by the rule-table work and changes as rows are reviewed (#12, #30).
Tests of the engine's logic must not break when a row's outcome or band changes, so they read tests/fixtures/kurallar.csv:
the draft table as of 9601bab, in the same schema (04-veri-modeli §3). It is test data, never shipped and never a source
of truth for an outcome. Tests of the product table itself (schema, validator: no errors) still read data/.
"""
import pathlib
import shutil
from unittest import mock

from nutriscan import config
from nutriscan.rules import load_rules

FIXTURE_RULES = pathlib.Path(__file__).resolve().parent / "fixtures" / "kurallar.csv"
FIXTURE_CONDITIONS = FIXTURE_RULES.parent / "durumlar.csv"   # the conditions table as of 9601bab, matching the rows
DATA = pathlib.Path(__file__).resolve().parents[1] / "data"


def fixture_rules(include_drafts=True):
    """The fixture has no source catalog of its own: reasons carry its source ids, whatever data/kaynaklar.csv lists.
    Without this, adding or editing the product catalog (#13) changes the fixture's reasons and the golden record."""
    with mock.patch.object(config, "sources_path", return_value=FIXTURE_RULES.parent / "kaynaklar-yok.csv"):
        return load_rules(FIXTURE_RULES, include_drafts=include_drafts)


def copy_data_with_fixture(dest: pathlib.Path, source: pathlib.Path = DATA) -> pathlib.Path:
    """Copy data/ to dest/data and replace its rule table with the fixture; returns the copied data folder.

    The product source catalog (data/kaynaklar.csv, #13) is left out: it lists the product table's sources, not the
    fixture's, so the copy would report unknown sources that no test introduced. Tests that need a catalog write one."""
    data = dest / "data"
    shutil.copytree(source, data)
    shutil.copyfile(FIXTURE_RULES, data / "kurallar" / "kurallar.csv")
    (data / "kaynaklar.csv").unlink(missing_ok=True)
    return data
