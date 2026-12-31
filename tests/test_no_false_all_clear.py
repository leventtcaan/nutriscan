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

    def outcome(self, label, condition="colyak"):
        return analyze(label, {}, False, [condition], self.dictionary, include_drafts=True).results[condition]["sonuc"]

    def test_a_source_named_before_the_heading_keeps_the_label_open(self):
        for label in ("Buğday unu İçindekiler: su. Glutensiz.", "Marka buğday unu\nİçindekiler: su. Glutensiz.",
                      "Arpa şehriye\nMarka\nİçindekiler: su. Glutensiz."):
            with self.subTest(label):
                self.assertEqual(self.outcome(label), UNVERIFIED)

    def test_a_name_alone_never_refuses_a_product(self):
        for title in ("Marka Çıtır Lezzet", "Glutensiz Un", "Glutensiz buğday nişastası", "Glutensiz\nEkmek", "Ekmek", "Makarna",
                      "Kara buğday unu"):
            with self.subTest(title):
                self.assertEqual(self.outcome(f"{title}\nİçindekiler: mısır unu, su. Glutensiz."), NO_ISSUE)

    def test_a_name_says_nothing_new_about_the_other_conditions(self):
        for title in ("Sütsüz Krema", "Süt\niçermez", "Vegan Tereyağı", "Sütsüz Bitkisel Süt", "30 g gevrek ve 125 ml süt", "Tam yağlı süt"):
            with self.subTest(title):
                self.assertEqual(self.outcome(f"{title} İçindekiler: mısır unu, su.", "sut_alerjisi"), UNVERIFIED)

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
