"""Labels where something was read and then lost on the way, so that a "glutensiz" claim cleared them (red line 3)."""
import unittest

from nutriscan.matching.lexical import Dictionary
from nutriscan.pipeline import analyze
from nutriscan.types import Outcome

NO_ISSUE, NOT_SUITABLE, UNVERIFIED = (each.value for each in (Outcome.NO_ISSUE_FOUND, Outcome.NOT_SUITABLE, Outcome.UNVERIFIED))


class NoFalseAllClearTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dictionary = Dictionary(include_drafts=True)

    def outcome(self, label):
        return analyze(label, {}, False, ["colyak"], self.dictionary).results["colyak"]["sonuc"]

    def test_a_food_named_before_the_heading_counts(self):
        for label in ("Buğday unu İçindekiler: su. Glutensiz.", "Ülker buğday unu\nİçindekiler: su. Glutensiz.",
                      "Buğday unu\nMarka A.Ş.\nİçindekiler: su. Glutensiz."):
            with self.subTest(label):
                self.assertEqual(self.outcome(label), NOT_SUITABLE)

    def test_a_title_that_names_no_known_food_is_still_only_a_title(self):
        for label in ("Marka Çıtır Lezzet İçindekiler: mısır unu, su. Glutensiz.", "Glutensiz Çıtır İçindekiler: mısır unu."):
            with self.subTest(label):
                self.assertEqual(self.outcome(label), NO_ISSUE)

    def test_a_claim_that_is_taken_back_clears_nothing(self):
        for label in ("Glutensiz olmayan ürün İçindekiler: su.", "Glutensiz sayılmaz İçindekiler: su.",
                      "Glutensiz olmadığı için İçindekiler: su.", "Su. Glutensiz olmayan ürün."):
            with self.subTest(label):
                self.assertEqual(self.outcome(label), UNVERIFIED)

    def test_a_warning_cut_off_before_its_food_leaves_the_label_open(self):
        for label in ("Su. Glutensiz. May contain:", "Su. Glutensiz. Contains:", "Su. Glutensiz. May contain traces of .",
                      "Su. Glutensiz. Kann Spuren von enthalten."):
            with self.subTest(label):
                self.assertEqual(self.outcome(label), UNVERIFIED)

    def test_a_guessed_source_opens_no_exemption(self):
        self.assertEqual(self.outcome("glikoz şurubu (buğda)"), self.outcome("buğda"))
        self.assertNotEqual(self.outcome("glikoz şurubu (buğday)"), NOT_SUITABLE)


if __name__ == "__main__":
    unittest.main()
