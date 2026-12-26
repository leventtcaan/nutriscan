"""Oats in the coeliac rows (#30): TGK Annex 1 lists oats among the cereals containing gluten; Codex CXS 118 footnote 1
says most, not all, coeliac people tolerate uncontaminated oats. Drafts are switched on here only to read the outcome."""
import itertools
import unittest

from nutriscan.pipeline import analyze
from nutriscan.rules import load_rules
from nutriscan.rules.engine import active_rules


class OatRuleTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.rules = load_rules(include_drafts=True)

    def outcome(self, text):
        result = analyze(text, {}, False, ["colyak"], rules=self.rules, include_drafts=True).results["colyak"]
        return result["sonuc"], [reason["kural_id"] for reason in result["kurallar"]]

    def test_plain_oats_are_not_suitable(self):
        for text in ("Yulaf ezmesi, şeker", "Yulaf, tuz"):
            with self.subTest(text):
                self.assertEqual(self.outcome(text), ("Uygun değil", ["CEL-05"]))

    def test_oats_named_gluten_free_stay_caution(self):
        self.assertEqual(self.outcome("gluten-free oats, salt"), ("Dikkat", ["CEL-06"]))

    def test_a_gluten_free_claim_does_not_soften_plain_oats(self):
        self.assertEqual(self.outcome("Yulaf, tuz. Glutensiz.")[0], "Uygun değil")

    def test_oat_warning_and_oat_free_labels_are_unchanged(self):
        self.assertEqual(self.outcome("Eser miktarda yulaf içerebilir. Şeker"), ("Dikkat", ["CEL-02"]))
        self.assertEqual(self.outcome("Mısır unu, tuz. Glutensiz.")[0], "Engel bulunmadı")

    def test_claim_never_clears_a_label_while_a_gluten_row_waits_for_review(self):
        """Rows are reviewed at different times; a "glutensiz" claim must not win because the row that would object
        is still a draft."""
        labels = {"CEL-01": "Buğday unu, tuz. Glutensiz.", "CEL-02": "Mısır unu. Glutensiz. Eser miktarda gluten içerebilir.",
                  "CEL-05": "Yulaf, tuz. Glutensiz.", "CEL-06": "gluten-free oats, salt. Glutensiz."}
        others = ["CEL-01", "CEL-02", "CEL-04", "CEL-05", "CEL-06"]
        seen = set()
        for size in range(len(others) + 1):
            for reviewed in itertools.combinations(others, size):
                rows = [dict(row, durum_satir="etkin", kontrol_eden_1="first", kontrol_eden_2="second")
                        if row["kural_id"] in {"CEL-03", *reviewed} else row for row in self.rules]
                active = active_rules(rows)
                key = frozenset(row["kural_id"] for row in active)      # same active table, same answer
                if key in seen:
                    continue
                seen.add(key)
                for rule_id, text in labels.items():
                    with self.subTest(reviewed=reviewed, label=rule_id):
                        result = analyze(text, {}, False, ["colyak"], rules=active).results["colyak"]
                        self.assertNotEqual(result["sonuc"], "Engel bulunmadı")


if __name__ == "__main__":
    unittest.main()
