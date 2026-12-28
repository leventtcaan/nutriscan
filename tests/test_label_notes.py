import unittest

from nutriscan import pipeline
from nutriscan.matching import UNRECOGNISED_METHODS, Dictionary
from nutriscan.rules import load_rules


class LabelNotesTest(unittest.TestCase):
    """Notes every pack carries are no ingredients; a food beside them still counts (red line 3)."""

    @classmethod
    def setUpClass(cls):
        cls.dictionary = Dictionary()
        cls.rules = load_rules(include_drafts=True)

    def unread(self, text):
        result = pipeline.analyze(text, {}, False, ["colyak"], self.dictionary, self.rules, include_drafts=True)
        return [m.norm for m, x in result.matched + result.may_matched if x.method in UNRECOGNISED_METHODS]

    def test_headings_and_legal_notes_are_not_unread_ingredients(self):
        for note in ("Alerjen Uyarısı: Süt içerir.", "Türk Gıda Kodeksi'ne uygundur.",
                     "Türk Gıda Kodeksi'ne uygun olarak üretilmiştir.", "Kakao kuru maddesi en az %30."):
            with self.subTest(note):
                self.assertEqual(self.unread(f"Şeker, süt tozu. {note}"), [])

    def test_an_unknown_word_in_a_note_stays_unread(self):
        for note in ("Türk Gıda Kodeksi zerfin tebliğine uygundur", "en az %5 zerfin", "kakao en az %5 zerfin",
                     "kuru muhafaza ediniz"):
            with self.subTest(note):
                self.assertTrue(self.unread(f"Şeker, {note}"))

    def test_everyday_foods_are_known(self):
        self.assertEqual(self.unread("Toz tarçın, çörekotu, natürel sızma zeytinyağı, hindistan cevizi rendesi"), [])


if __name__ == "__main__":
    unittest.main()
