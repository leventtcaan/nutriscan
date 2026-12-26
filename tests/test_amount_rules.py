"""Draft amount rows of the product table (Ö-17): above the legal "low sugars / low sodium" claim limit → Dikkat;
at or below it the result stays Doğrulanamadı. A small number is never good news: the limit is not a clinical one."""
import csv
import unittest

from nutriscan import config
from nutriscan.api import create_app
from nutriscan.explain import TemplateExplainer
from nutriscan.pipeline import analyze
from nutriscan.rules import load_rules

RULES = load_rules(include_drafts=True)
BY_ID = {row["kural_id"]: row for row in RULES}
AMOUNT_ROWS = {"DM-03": "diyabet", "HT-03": "hipertansiyon", "CKD-04": "kronik_bobrek"}


def result(condition, liquid=False, **nutrition):
    return analyze("Şeker, su.", nutrition, liquid, [condition], rules=RULES, include_drafts=True).results[condition]


class AmountRowsTest(unittest.TestCase):
    def test_rows_are_unreviewed_drafts_with_a_legal_source(self):
        for rule_id, condition in AMOUNT_ROWS.items():
            with self.subTest(rule_id):
                row = BY_ID[rule_id]
                self.assertEqual((row["durum"], row["kural_turu"], row["durum_satir"], row["yazan"]),
                                 (condition, "miktar", "taslak", "leventtcaan"))
                self.assertEqual((row["kontrol_eden_1"], row["kontrol_eden_2"]), ("", ""))
                self.assertEqual((row["kaynak_id"], row["kaynak_turu"]), ("eu-1924-2006", "mevzuat"))
                self.assertIn("klinik", row["aciklama_tr"])

    def test_no_amount_row_can_give_a_positive_outcome(self):
        for row in RULES:
            if row["kural_turu"] == "miktar":
                self.assertNotIn("Engel bulunmadı", row["bantlar"])

    def test_sugars(self):
        cases = ((5, False, "Doğrulanamadı"), (5.1, False, "Dikkat"), (0, False, "Doğrulanamadı"),
                 (2.5, True, "Doğrulanamadı"), (2.6, True, "Dikkat"))
        for value, liquid, expected in cases:
            with self.subTest(value=value, liquid=liquid):
                got = result("diyabet", liquid, sekerler_g_100=value, karbonhidrat_g_100=20)
                self.assertEqual((got["sonuc"], [r["kural_id"] for r in got["kurallar"]]), (expected, ["DM-03"]))

    def test_sodium_also_from_salt(self):
        for condition in ("hipertansiyon", "kronik_bobrek"):
            for nutrition, expected in (({"sodyum_g_100": 0.12}, "Doğrulanamadı"), ({"sodyum_g_100": 0.13}, "Dikkat"),
                                        ({"tuz_g_100": 0.3}, "Doğrulanamadı"), ({"tuz_g_100": 1.4}, "Dikkat")):
                with self.subTest(condition=condition, **nutrition):
                    self.assertEqual(result(condition, **nutrition)["sonuc"], expected)

    def test_a_missing_value_does_not_hide_a_high_one(self):
        self.assertEqual(result("diyabet", sekerler_g_100=48)["sonuc"], "Dikkat")            # carbohydrate missing
        self.assertEqual(result("diyabet", karbonhidrat_g_100=20)["sonuc"], "Doğrulanamadı")
        self.assertEqual(result("hipertansiyon")["sonuc"], "Doğrulanamadı")

    def test_missing_sugars_are_asked_for(self):
        fired = result("diyabet", karbonhidrat_g_100=20)["kurallar"]
        self.assertEqual([r["kural_id"] for r in fired], ["DM-04"])
        self.assertEqual((BY_ID["DM-04"]["kural_turu"], BY_ID["DM-04"]["hedef"]), ("eksik_veri", "sekerler_g_100"))

    def test_defaults_wait_for_the_amount_row(self):
        for default, amount in (("DM-01", "DM-03"), ("HT-01", "HT-03"), ("CKD-01", "CKD-04")):
            self.assertIn(amount, BY_ID[default]["bagimlilik"].split("|"))

    def test_conditions_ask_for_the_values_and_say_the_limit_is_not_clinical(self):
        with config.conditions_path().open(encoding="utf-8", newline="") as file:
            rows = {row["durum_id"]: row for row in csv.DictReader(file)}
        self.assertEqual(rows["diyabet"]["gereken_besin"], "sekerler_g_100|karbonhidrat_g_100")
        for condition in AMOUNT_ROWS.values():
            self.assertIn("klinik eşik değildir", rows[condition]["kapsam_notu_tr"])


class ExplanationTest(unittest.TestCase):
    def test_a_value_below_the_limit_is_explained_as_not_clinical(self):
        reason = {"rule_type": "amount", "outcome": "UNVERIFIED", "detail": "şekerler 3 g / 100 g (≤ 5 g)",
                  "source": {"document": "Reg."}}
        results = [{"condition_id": "diyabet", "outcome": "UNVERIFIED", "outcome_label_tr": "Doğrulanamadı", "reasons": [reason]}]
        explanation = TemplateExplainer({"diyabet": "Diyabet"}).explain(results)
        self.assertTrue(explanation.guard_passed)
        self.assertIn("şekerler 3 g", explanation.text_tr)
        self.assertIn("klinik bir sınır değildir", explanation.text_tr)


if __name__ == "__main__":
    unittest.main()
