"""The local demo service (app/scripts/demo_service.py) shows sources as the product would: title and link."""
import importlib.util
import pathlib
import unittest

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


if __name__ == "__main__":
    unittest.main()
