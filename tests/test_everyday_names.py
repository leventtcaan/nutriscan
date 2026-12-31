"""Foods everybody in Türkiye knows by a name the source taxonomy does not have."""
import unittest

from nutriscan.matching.lexical import Dictionary
from nutriscan.pipeline import analyze


class EverydayNamesTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dictionary = Dictionary(include_drafts=True)

    def outcome(self, word, condition):
        return analyze(word, {}, False, [condition], self.dictionary, include_drafts=True).results[condition]["sonuc"]

    def test_the_source_behind_the_name_is_found(self):
        for condition, words in {
            "sut_alerjisi": ("ayran", "lor", "lor peyniri", "taze örgü peyniri", "çökelek", "labne", "kaşar", "tulum peyniri", "süt serumu", "kondanse süt"),
            "colyak": ("siyez unu", "kavılca", "karakılçık unu", "firik bulguru", "yufka", "erişte", "tarhana"),
            "balik_alerjisi": ("levrek", "çipura", "lüfer", "palamut"),
            "kereviz_alerjisi": ("kereviz kökü",),
            "susam_alerjisi": ("tahin helvası",),
        }.items():
            for word in words:
                with self.subTest(word):
                    self.assertEqual(self.outcome(word, condition), "Uygun değil")

    def test_a_version_made_without_it_is_not_taken_for_it(self):
        for word, condition in (("glutensiz erişte", "colyak"), ("karabuğday eriştesi", "colyak"), ("vegan kaşar", "sut_alerjisi"),
                                ("barbunya", "balik_alerjisi")):
            with self.subTest(word):
                self.assertEqual(self.outcome(word, condition), "Doğrulanamadı")

    def test_sulphites_are_told_from_sulphates(self):
        for word in ("potasyum metabisülfit", "potasyum bisülfit", "kalsiyum sülfit", "sülfür dioksit"):
            with self.subTest(word):
                self.assertEqual(self.outcome(word, "sulfit_hassasiyeti"), "Dikkat")
        for word in ("potasyum sülfat", "sodyum sülfat", "kalsiyum sülfat"):
            with self.subTest(word):
                self.assertEqual(self.outcome(word, "sulfit_hassasiyeti"), "Doğrulanamadı")


if __name__ == "__main__":
    unittest.main()
