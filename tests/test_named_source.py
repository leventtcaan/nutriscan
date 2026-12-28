"""An expression the dictionary does not know may still say its source: "arpa şehriye" is barley. The word is a guess
about the whole (red line 3): it can raise a result, never support a positive one."""
import unittest

from nutriscan.matching import Dictionary
from nutriscan.pipeline import analyze, match_all
from nutriscan.rules import load_rules
from nutriscan.text import split_label

DICTIONARY, RULES = Dictionary(), load_rules()


def result(text):
    return analyze(text, {}, False, ["colyak"], DICTIONARY, RULES).results["colyak"]


def concepts(text):
    mentions, may, _ = split_label(text)
    return {m.norm: x.concept_id for m, x in match_all(DICTIONARY, mentions + may)}


class NamedSourceTest(unittest.TestCase):
    def test_a_grain_named_in_an_unknown_expression_is_seen(self):
        for text in ("Mısır, arpa maltı ekstresi.", "Arpa şehriye, tuz.", "Tam buğday makarnası.", "Sade durum buğdayı makarnası.",
                     "Pirinç, çavdar ekşi mayası.", "Tam tahıllı yulaf.", "Corn, contains gluten.",
                     "Sucre, farine de blé.", "Misir, arpa sehriye."):
            with self.subTest(text):
                self.assertEqual(result(text)["sonuc"], "Uygun değil")

    def test_the_other_half_of_a_joined_item_is_not_lost(self):
        self.assertIn("en:hazelnut", concepts("arpa şehriye ve fındık").values())

    def test_an_exempt_or_denied_grain_stays_unread(self):
        for text in ("Buğday bazlı glikoz karışımı.", "Buğdaydan elde edilen dekstroz tozu.", "Glutensiz yulaf patlağı.",
                     "Kara buğday patlağı.", "Karabuğday patlağı.", "Buğday kırığı içermez.", "Contains no gluten.",
                     "Farine de blé noir."):
            with self.subTest(text):
                self.assertNotEqual(result(text)["sonuc"], "Uygun değil")
                self.assertNotEqual(result(text)["sonuc"], "Engel bulunmadı")

    def test_a_trace_note_is_not_an_ingredient(self):
        self.assertNotEqual(result("Mısır. Buğday işlenen tesiste üretilmiştir.")["sonuc"], "Uygun değil")

    def test_it_never_supports_a_positive_result(self):
        self.assertNotEqual(result("Mısır unu, arpa şehriye. Glutensiz.")["sonuc"], "Engel bulunmadı")

    def test_an_expression_the_dictionary_knows_is_left_alone(self):
        self.assertEqual(concepts("buğday unu")["buğday unu"], "en:wheat-flour")
