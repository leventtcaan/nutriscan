"""The local demo service (app/scripts/demo_service.py) shows sources as the product would: title and link."""
import importlib.util
import pathlib
import sys
import unittest

from fastapi.testclient import TestClient

SCRIPT = pathlib.Path(__file__).resolve().parents[1] / "app" / "scripts" / "demo_service.py"


def load_script():
    spec = importlib.util.spec_from_file_location("demo_service", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)   # the server starts only under __main__
    return module


class DemoRulesTest(unittest.TestCase):
    def test_rows_carry_the_catalog_title_and_link_and_stay_test_reviewed(self):
        rows = {r["kural_id"]: r for r in load_script().demo_rules()}
        self.assertEqual(rows["CEL-01"]["kaynak_url"], "https://eur-lex.europa.eu/eli/reg/2011/1169/oj/eng")
        self.assertTrue(rows["CEL-01"]["kaynak_baslik"].startswith("Regulation (EU) No 1169/2011"))
        self.assertEqual(rows["CEL-01"]["kontrol_eden_1"], "Test A")   # the fixture's test reviewers, not real ones


class DemoConditionsTest(unittest.TestCase):
    """The demo opens the fixture conditions next to the fixture rules: DM-01 reads sugars, so the app must ask for them.
    The product table (data/kurallar/durumlar.csv) asks for carbohydrate since #62; the product service keeps reading it."""

    def required(self, app, condition_id):
        conditions = TestClient(app).get("/v1/conditions").json()["conditions"]
        return next(c["required_nutrition"] for c in conditions if c["condition_id"] == condition_id)

    def test_demo_service_asks_diabetes_for_sugars(self):
        self.assertEqual(self.required(load_script().demo_app(), "diyabet"), ["sugars_g"])

    def test_product_service_still_reads_the_product_conditions(self):
        sys.path.insert(0, str(SCRIPT.parents[2] / "service"))
        from nutriscan.api import create_app
        self.assertEqual(self.required(create_app(rate_limit_per_minute=0), "diyabet"), ["carbohydrate_g"])

    def test_api_test_conditions_ask_for_the_same_nutrients_as_the_fixture(self):
        import csv

        from api_fixtures import CONDITIONS_ROWS
        from rule_fixture import FIXTURE_CONDITIONS
        with FIXTURE_CONDITIONS.open(encoding="utf-8", newline="") as file:
            fixture = {row["durum_id"]: row["gereken_besin"] for row in csv.DictReader(file)}
        self.assertEqual({row["durum_id"]: row["gereken_besin"] for row in CONDITIONS_ROWS}, fixture)


if __name__ == "__main__":
    unittest.main()
