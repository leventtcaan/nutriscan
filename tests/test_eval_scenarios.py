"""Rule exam (#34, docs/tasarim/09-degerlendirme-protokolu.md §5): scenarios written before the system runs, checked by a
second person, then run through the same pipeline the product uses."""
import json
import pathlib
import tempfile
import textwrap
import unittest

from eval.kod import scenarios
from nutriscan.rules import load_rules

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
    review = {"durum_satir": "etkin", "kontrol_eden_1": "Test A", "kontrol_eden_2": "Test B", "kontrol_tarihi": "2026-11-28"}
    return [{**r, **review} if r["durum"] in conditions else r for r in load_rules(include_drafts=True)]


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
        self.assertTrue(all(c["actual"] == "Doğrulanamadı" for c in result["cases"]))
        self.assertEqual(scenarios.run(self.scenarios, include_drafts=True)["mode"], "drafts (dry run)")

    def test_report_file(self):
        with tempfile.TemporaryDirectory() as d:
            out = scenarios.write_report(pathlib.Path(d), scenarios.run(self.scenarios, rules=reviewed()))
            data = json.loads(out.with_suffix(".json").read_text(encoding="utf-8"))
            self.assertEqual(data["metrics"]["missed_warning"]["k"], 0)
            self.assertIn("versions", data)
            self.assertIn("SC-007", out.with_suffix(".md").read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
