"""Record app/src/api/mock/analysis-reviewed.json from the real service.

The product rule table has no active row yet (red line 1), so every live result is UNVERIFIED. To show and test all four
result labels, this runs the service's own code (create_app) with the test fixture table (tests/fixtures/kurallar.csv)
marked as reviewed by two test reviewers, exactly as tests/api_fixtures.py does. It is test data: never a product result.

Run from the repository root: .venv/bin/python app/scripts/record_reviewed_fixture.py
"""
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / "service"), str(ROOT / "tests")]

from fastapi.testclient import TestClient  # noqa: E402

from api_fixtures import DICTIONARY, reviewed_rows  # noqa: E402
from nutriscan.api import create_app  # noqa: E402
from rule_fixture import FIXTURE_CONDITIONS  # noqa: E402   the conditions the fixture rows were written for

# The request example of docs/tasarim/openapi.yaml without its 'may contain milk' sentence and salt value, so the
# selection yields every label: NOT_SUITABLE, CAUTION, NO_ISSUE_FOUND, UNVERIFIED (one of them with missing_inputs).
BODY = {
    "ingredients_text": "İçindekiler: buğday unu, şeker, glikoz şurubu, bitkisel yağ (palm), renklendirici (E102).",
    "nutrition": {"basis": "per_100g", "sugars_g": 48},
    "conditions": ["colyak", "diyabet", "kronik_bobrek", "fenilketonuri", "sulfit_hassasiyeti", "laktoz_intoleransi",
                   "hipertansiyon"],
}

client = TestClient(create_app(rules=reviewed_rows(), conditions_path=FIXTURE_CONDITIONS, dictionary=DICTIONARY,
                              rate_limit_per_minute=0))
response = client.post("/v1/analyses", json=BODY)
response.raise_for_status()
out = ROOT / "app" / "src" / "api" / "mock" / "analysis-reviewed.json"
out.write_text(json.dumps(response.json(), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
for result in response.json()["results"]:
    print(result["condition_id"], result["outcome"], result.get("missing_inputs"), result.get("unknown_mentions"))
