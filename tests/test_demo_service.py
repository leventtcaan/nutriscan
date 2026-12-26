"""The demo service (app/scripts/demo_service.py) runs the product's draft rows, says so, and changes nothing else."""
import contextlib
import importlib.util
import io
import pathlib
import unittest
from unittest import mock

from fastapi.testclient import TestClient

from nutriscan.api import create_app
from nutriscan.rules import active_rules, load_rules

ROOT = pathlib.Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "app" / "scripts" / "demo_service.py"
WAFER = (ROOT / "tests" / "fixtures" / "ocr" / "gofret_apple_vision.txt").read_text(encoding="utf-8")


def load_script():
    spec = importlib.util.spec_from_file_location("demo_service", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)   # the server starts only under __main__
    return module


DEMO = load_script()


class DemoRulesTest(unittest.TestCase):
    def test_every_draft_row_of_the_product_table_is_on_and_marked_as_pending(self):
        product = {row["kural_id"]: row for row in load_rules(include_drafts=True)}
        active = {row["kural_id"]: row for row in active_rules(DEMO.demo_rules())}
        self.assertEqual(set(active), {rule_id for rule_id, row in product.items() if row["durum_satir"] != "emekli"})
        for rule_id, row in active.items():
            if product[rule_id]["durum_satir"] == "taslak":
                self.assertIn("ekip onayı bekliyor", row["kontrol_eden_1"])
                self.assertIn("ekip onayı bekliyor", row["kontrol_eden_2"])
        self.assertTrue(active["CEL-01"]["kaynak_url"].startswith("https://www.resmigazete.gov.tr/"))

    def test_retired_rows_stay_off(self):
        rows = load_rules(include_drafts=True)
        retired = [{**row, "durum_satir": "emekli"} if row["kural_id"] == "SUL-03" else row for row in rows]
        with mock.patch.object(DEMO, "load_rules", return_value=retired):
            self.assertNotIn("SUL-03", {row["kural_id"] for row in active_rules(DEMO.demo_rules())})


class DemoResponseTest(unittest.TestCase):
    BODY = {"ingredients_text": WAFER, "nutrition": {"basis": "per_100g", "sugars_g": 40, "salt_g": 0.2},
            "conditions": ["colyak", "laktoz_intoleransi", "diyabet", "hipertansiyon"]}

    def test_the_disclaimer_says_it_is_a_demo_and_the_product_text_is_unchanged(self):
        def disclaimer(app):
            return TestClient(app).post("/v1/analyses", json=self.BODY).json()["disclaimer"]
        self.assertEqual(disclaimer(DEMO.demo_app()), "Demo: kurallar ekip onayında. Teşhis değildir.")
        self.assertEqual(disclaimer(create_app(rate_limit_per_minute=0)),
                         "Bu bilgi tıbbi tavsiye değildir; teşhis ya da tedavi amacı taşımaz.")

    def post(self, app):
        response = TestClient(app).post("/v1/analyses", json=self.BODY)
        self.assertEqual(response.status_code, 200)
        return {r["condition_id"]: r for r in response.json()["results"]}

    def test_the_wafer_label_end_to_end(self):
        results = self.post(DEMO.demo_app())
        self.assertEqual({k: r["outcome"] for k, r in results.items()},
                         {"colyak": "NOT_SUITABLE", "laktoz_intoleransi": "CAUTION", "diyabet": "CAUTION",
                          "hipertansiyon": "UNVERIFIED"})
        for result in results.values():
            self.assertTrue(result["coverage"]["note_tr"].startswith("DEMO: kurallar ekip onayı bekliyor."))

    def test_the_product_service_never_uses_a_draft(self):
        results = self.post(create_app(rate_limit_per_minute=0))
        reviewed = {row["durum"] for row in load_rules()}
        for condition, result in results.items():
            with self.subTest(condition):
                self.assertNotIn("DEMO", result["coverage"]["note_tr"])
                if condition not in reviewed:
                    self.assertEqual((result["outcome"], result["coverage"]["active_rules"]), ("UNVERIFIED", 0))

    def test_both_services_ask_diabetes_for_sugars_and_carbohydrate(self):
        for app in (DEMO.demo_app(), create_app(rate_limit_per_minute=0)):
            conditions = TestClient(app).get("/v1/conditions").json()["conditions"]
            required = next(c["required_nutrition"] for c in conditions if c["condition_id"] == "diyabet")
            self.assertEqual(required, ["sugars_g", "carbohydrate_g"])


class ListenTest(unittest.TestCase):
    def start(self, *argv, address="192.168.1.5"):
        output = io.StringIO()
        with mock.patch.object(DEMO.uvicorn, "run") as run, mock.patch.object(DEMO, "lan_address", return_value=address), \
                mock.patch.object(DEMO, "local_name", return_value=None), \
                mock.patch.object(DEMO, "demo_app"), contextlib.redirect_stdout(output):
            DEMO.main(list(argv))
        return run.call_args.kwargs, output.getvalue()

    def test_loopback_unless_asked(self):
        options, output = self.start()
        self.assertEqual((options["host"], options["port"], options["access_log"]), ("127.0.0.1", 8000, False))
        self.assertIn("ekip onayı bekliyor", output)

    def test_lan_prints_the_address_for_the_phone(self):
        options, output = self.start("8010", "--lan")
        self.assertEqual((options["host"], options["port"], options["access_log"]), ("0.0.0.0", 8010, False))
        self.assertIn("Telefona yazılacak adres: http://192.168.1.5:8010", output)

    def test_the_computer_name_is_used_only_when_a_phone_can_find_it(self):
        self.assertEqual(DEMO.local_name("My-Mac.local"), "my-mac.local")
        for name in ("my-mac", "my-mac.example.com", "a.b.local", ""):
            with self.subTest(name):
                self.assertIsNone(DEMO.local_name(name))

    def test_lan_without_a_network_says_so(self):
        _, output = self.start("--lan", address=None)
        self.assertIn("Yerel ağ adresi bulunamadı", output)
        self.assertNotIn("http://None", output)


class FixtureTest(unittest.TestCase):
    def test_api_test_conditions_ask_for_the_same_nutrients_as_the_fixture(self):
        import csv

        from api_fixtures import CONDITIONS_ROWS
        from rule_fixture import FIXTURE_CONDITIONS
        with FIXTURE_CONDITIONS.open(encoding="utf-8", newline="") as file:
            fixture = {row["durum_id"]: row["gereken_besin"] for row in csv.DictReader(file)}
        self.assertEqual({row["durum_id"]: row["gereken_besin"] for row in CONDITIONS_ROWS}, fixture)


if __name__ == "__main__":
    unittest.main()
