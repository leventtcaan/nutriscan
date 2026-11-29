"""Run the real analysis service on the TEST rule table, for a local app demo only.

The product rule table has no active row yet (red line 1), so the product service answers "Doğrulanamadı" for every
condition. To demo the four result labels end to end over the network, this starts the service's own code (create_app)
with the test fixture table (tests/fixtures/kurallar.csv) marked as reviewed by two test reviewers, exactly as
tests/api_fixtures.py and app/scripts/record_reviewed_fixture.py do, and with the conditions those rows were written for
(tests/fixtures/durumlar.csv), so the app asks for the nutrients the test rows read. It is test data: never a product
result.

Start the app with EXPO_PUBLIC_TEST_RULES=1 next to EXPO_PUBLIC_API_URL so every result screen says so.

Run from the repository root: .venv/bin/python app/scripts/demo_service.py [port]   (default 8000, loopback only)
"""
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / "service"), str(ROOT / "tests")]

import uvicorn  # noqa: E402

from api_fixtures import DICTIONARY, reviewed_rows  # noqa: E402
from nutriscan.api import create_app  # noqa: E402
from nutriscan.rules import load_rules  # noqa: E402
from rule_fixture import FIXTURE_CONDITIONS, FIXTURE_RULES  # noqa: E402


def demo_rules():
    """The test rows, with source titles and links from data/kaynaklar.csv so the demo reads sources as the product
    does. The tests keep the fixture catalog-free (golden record); the demo has no such need."""
    catalog = {row["kural_id"]: row for row in load_rules(FIXTURE_RULES, include_drafts=True)}
    return [{**row, **{key: catalog[row["kural_id"]][key] for key in ("kaynak_baslik", "kaynak_url")
                       if key in catalog[row["kural_id"]]}}
            for row in reviewed_rows()]


def demo_app():
    """The product conditions table changes with the product rules (#62: diabetes asks for carbohydrate); the fixture
    rows read sugars, so the demo opens the fixture conditions that match them."""
    return create_app(rules=demo_rules(), conditions_path=FIXTURE_CONDITIONS, dictionary=DICTIONARY)


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    print("TEST RULE TABLE (tests/fixtures/kurallar.csv, test reviewers): demo only, not a product result.", flush=True)
    print(f"App: EXPO_PUBLIC_API_URL=http://localhost:{port} EXPO_PUBLIC_TEST_RULES=1 npx expo start -c --ios", flush=True)
    uvicorn.run(demo_app(), host="127.0.0.1", port=port, access_log=False)
