"""A guess raises a result and never supports a positive one, also when it is the only thing read on the label (D11)."""
import unittest

from nutriscan.pipeline import analyze
from rule_fixture import fixture_rules


def outcomes(text, **nutrition):
    results = analyze(text, nutrition, liquid=False, conditions=["hipertansiyon", "laktoz_intoleransi"], rules=fixture_rules(),
                      include_drafts=True).results
    return {condition: result["sonuc"] for condition, result in results.items()}


class GuessGateTest(unittest.TestCase):
    def test_a_label_where_only_a_guess_was_read_is_not_a_read_label(self):
        found = outcomes("1L e Yağlı Süt Pinat", tuz_g_100=0.05)
        self.assertEqual(found["laktoz_intoleransi"], "Dikkat")
        self.assertEqual(found["hipertansiyon"], "Doğrulanamadı")

    def test_a_certain_ingredient_next_to_it_counts(self):
        self.assertEqual(outcomes("süt, tuz", tuz_g_100=0.05)["hipertansiyon"], "Engel bulunmadı")

    def test_everyday_sentences_name_the_milk(self):
        for text in ("Pastörize edilmiş inek süt", "Sadece inek sütü ve yoğurt mayasıyla üretilmiştir", "İnek milk", "%1 Yağlı UHT Süt"):
            self.assertEqual(outcomes(text)["laktoz_intoleransi"], "Dikkat", text)


if __name__ == "__main__":
    unittest.main()
