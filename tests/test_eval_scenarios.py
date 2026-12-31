"""Rule exam (#34, docs/tasarim/09-degerlendirme-protokolu.md §5): scenarios written before the system runs, checked by a
second person, then run through the same pipeline the product uses."""
import json
import pathlib
import tempfile
import textwrap
import unittest

from eval.kod import scenarios
from nutriscan.rules import load_rules
from rule_fixture import fixture_rules

SCENARIO = """\
id: SC-007
urun: "bisküvi (saha:antalya-01, foto 0034)"
icindekiler: "buğday unu, şeker, glikoz şurubu, bitkisel yağ (palm), renklendirici (E102). Eser miktarda süt içerebilir."
besin: {basis: per_100g, sugars_g: 48, salt_g: 0.3}
beklenen:
  colyak:             {sonuc: Uygun değil, gerekce: "buğday unu → buğday", kaynak: "1169/2011 Ek II md.1"}
  diyabet:            {sonuc: Dikkat,      gerekce: "şekerler 48 g > 5 g",  kaynak: "1924/2006 Ek"}
  laktoz_intoleransi: {sonuc: Dikkat,      gerekce: "süt içerebilir",       kaynak: "ekip kararı"}
yazan: Hilal
kontrol_eden: Ozan
yazildi: 2026-12-02
"""


def reviewed(conditions=("colyak", "diyabet", "laktoz_intoleransi")):
    """Fixture rows (tests/fixtures/kurallar.csv) for `conditions`, marked as reviewed: the runner is tested, not the table."""
    review = {"durum_satir": "etkin", "kontrol_eden_1": "Test A", "kontrol_eden_2": "Test B", "kontrol_tarihi": "2026-11-28"}
    return [{**r, **review} if r["durum"] in conditions else r for r in fixture_rules()]


class LoadTest(unittest.TestCase):
    def write(self, text, name="sc-007.yaml"):
        d = pathlib.Path(tempfile.mkdtemp())
        (d / name).write_text(textwrap.dedent(text), encoding="utf-8")
        return d

    def test_reads_the_protocol_format(self):
        [s] = scenarios.load(self.write(SCENARIO))
        self.assertEqual((s["id"], s["besin"]["sugars_g"], s["beklenen"]["diyabet"]["sonuc"]), ("SC-007", 48, "Dikkat"))

    def test_rejects_invalid_scenarios(self):
        broken = {
            "unknown label": SCENARIO.replace("sonuc: Dikkat,      gerekce: \"şekerler", "sonuc: Güvenli,     gerekce: \"şekerler"),
            "same person twice": SCENARIO.replace("kontrol_eden: Ozan", "kontrol_eden: hilal"),
            "no reviewer": SCENARIO.replace("kontrol_eden: Ozan\n", ""),
            "no expectation": SCENARIO.split("beklenen:")[0] + "yazan: Hilal\nkontrol_eden: Ozan\n",
        }
        for name, text in broken.items():
            with self.subTest(name), self.assertRaises(ValueError):
                scenarios.load(self.write(text))

    def test_rejects_malformed_inputs(self):
        broken = {
            "unknown top-level key": SCENARIO + "ekstra: 1\n",
            "duplicate mapping key": SCENARIO + "yazan: Hilal\n",
            "duplicate nested key": SCENARIO.replace("salt_g: 0.3", "salt_g: 0.3, sugars_g: 1"),
            "empty gerekce": SCENARIO.replace('gerekce: "süt içerebilir"', 'gerekce: ""'),
            "missing kaynak": SCENARIO.replace('"süt içerebilir",       kaynak: "ekip kararı"}', '"süt içerebilir"}'),
            "nutrient without basis": SCENARIO.replace("basis: per_100g, ", ""),
            "negative nutrient": SCENARIO.replace("sugars_g: 48", "sugars_g: -1"),
        }
        for name, text in broken.items():
            with self.subTest(name), self.assertRaises(ValueError):
                scenarios.load(self.write(text))

    def test_yml_files_and_empty_directories_are_rejected(self):
        with self.assertRaisesRegex(ValueError, r"\.yaml"):
            scenarios.load(self.write(SCENARIO, name="sc-007.yml"))
        with self.assertRaises(ValueError):
            scenarios.load(pathlib.Path(tempfile.mkdtemp()))

    def test_ids_are_unique(self):
        d = self.write(SCENARIO)
        (d / "copy.yaml").write_text(SCENARIO, encoding="utf-8")
        with self.assertRaises(ValueError):
            scenarios.load(d)


class RunTest(unittest.TestCase):
    def setUp(self):
        d = pathlib.Path(tempfile.mkdtemp())
        (d / "sc-007.yaml").write_text(SCENARIO, encoding="utf-8")
        self.scenarios = scenarios.load(d)

    def test_cases_compare_expected_with_the_pipeline(self):
        result = scenarios.run(self.scenarios, rules=reviewed())
        got = {(c["scenario"], c["condition"]): (c["expected"], c["actual"]) for c in result["cases"]}
        self.assertEqual(got[("SC-007", "colyak")], ("Uygun değil", "Uygun değil"))
        self.assertEqual(got[("SC-007", "diyabet")], ("Dikkat", "Dikkat"))
        self.assertEqual(got[("SC-007", "laktoz_intoleransi")], ("Dikkat", "Dikkat"))
        self.assertEqual(result["metrics"]["n"], 3)
        self.assertEqual(result["metrics"]["exact_match"]["k"], 3)

    def test_unknown_condition_id_is_an_error(self):
        # A typo would otherwise be scored as a condition without rules ("Doğrulanamadı") and pass silently.
        broken = [{**self.scenarios[0], "beklenen": {"colyakk": {"sonuc": "Uygun değil"}}}]
        with self.assertRaises(ValueError):
            scenarios.run(broken, rules=reviewed())

    def test_product_mode_by_default(self):
        # The exam measures the product: draft rows do not count unless asked for (dry run).
        result = scenarios.run(self.scenarios)
        self.assertEqual(result["mode"], "product")
        self.assertEqual(result["rules_used"], load_rules())
        self.assertTrue(all(row["durum_satir"] == "etkin" for row in result["rules_used"]))
        self.assertFalse(result["dictionary_drafts"])                            # a server leaves draft dictionary rows out too
        dry = scenarios.run(self.scenarios, include_drafts=True)
        self.assertEqual((dry["mode"], dry["dictionary_drafts"]), ("drafts (dry run)", True))

    def test_run_reports_what_was_used(self):
        result = scenarios.run(self.scenarios, rules=reviewed())
        self.assertEqual(result["n_scenarios"], 1)
        self.assertRegex(result["scenarios_sha256"], r"^[0-9a-f]{64}$")
        self.assertEqual(result["rules_used"], reviewed())                       # supplied rows are used as given
        product = scenarios.run(self.scenarios)["rules_used"]
        self.assertTrue(all(r["durum_satir"] == "etkin" for r in product))       # product: active rows only
        self.assertGreater(len(scenarios.run(self.scenarios, include_drafts=True)["rules_used"]), len(product))

    def test_report_name_carries_the_mode_and_hash_of_rules_used(self):
        from nutriscan.api.versions import build_versions
        with tempfile.TemporaryDirectory() as d:
            names = {}
            for label, result in (("product", scenarios.run(self.scenarios)),
                                  ("dry", scenarios.run(self.scenarios, include_drafts=True)),
                                  ("supplied", scenarios.run(self.scenarios, rules=reviewed()))):
                out = scenarios.write_report(pathlib.Path(d), result)
                names[label] = out.name
                data = json.loads(out.with_suffix(".json").read_text(encoding="utf-8"))
                self.assertEqual(data["versions"]["rules"], build_versions(result["rules_used"])["rules"])
                self.assertEqual(data["versions"]["kb"].endswith("+taslak"), label != "product")
                self.assertEqual((data["n_scenarios"], data["scenarios_sha256"]), (1, result["scenarios_sha256"]))
            self.assertRegex(names["product"], r"-kural-sinavi$")
            self.assertRegex(names["dry"], r"-kural-sinavi-taslak$")
            self.assertRegex(names["supplied"], r"-kural-sinavi-verilen$")
            self.assertEqual(len(set(names.values())), 3)

    def test_conditional_rates_have_their_own_denominators(self):
        # 3 cases, all expected warnings except none -> build a mixed set: expected Dikkat/Uygun değil = 3 here.
        cases = [{"scenario": "S", "condition": c, "expected": e, "actual": a, "expected_reason": "r", "actual_reasons": []}
                 for c, e, a in (("a", "Dikkat", "Doğrulanamadı"), ("b", "Engel bulunmadı", "Dikkat"),
                                 ("c", "Uygun değil", "Uygun değil"), ("d", "Engel bulunmadı", "Engel bulunmadı"))]
        from eval.kod import metrics
        result = {"mode": "product", "dictionary_drafts": False, "cases": cases, "rules_used": [], "n_scenarios": 1, "scenarios_sha256": "x",
                  "metrics": metrics.scenario_report([{"expected": c["expected"], "actual": c["actual"]} for c in cases])}
        with tempfile.TemporaryDirectory() as d:
            out = scenarios.write_report(pathlib.Path(d), result)
            data = json.loads(out.with_suffix(".json").read_text(encoding="utf-8"))
            self.assertEqual((data["conditional"]["missed_warning"]["k"], data["conditional"]["missed_warning"]["n"]), (1, 2))
            self.assertEqual((data["conditional"]["unnecessary_warning"]["k"], data["conditional"]["unnecessary_warning"]["n"]), (1, 3))
            self.assertIn("1/2", out.with_suffix(".md").read_text(encoding="utf-8"))

    def test_report_file(self):
        with tempfile.TemporaryDirectory() as d:
            out = scenarios.write_report(pathlib.Path(d), scenarios.run(self.scenarios, rules=reviewed()))
            data = json.loads(out.with_suffix(".json").read_text(encoding="utf-8"))
            self.assertEqual(data["metrics"]["missed_warning"]["k"], 0)
            self.assertIn("versions", data)
            self.assertIn("SC-007", out.with_suffix(".md").read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
