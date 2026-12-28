"""Labels in other languages: the words come from the same source as the Turkish ones, and warnings are read too."""
import unittest

from nutriscan import pipeline
from nutriscan.api.limits import bounded
from nutriscan.matching import UNRECOGNISED_METHODS, Dictionary
from nutriscan.rules import load_rules

DICTIONARY, RULES = Dictionary(), load_rules(include_drafts=True)
CONDITIONS = ["colyak", "laktoz_intoleransi", "sut_alerjisi", "yumurta_alerjisi", "sert_kabuklu_alerjisi"]


def read(text):
    return pipeline.analyze(text, {}, False, CONDITIONS, DICTIONARY, RULES, include_drafts=True)


def unread(result):
    return [m.raw for m, x in result.matched + result.may_matched if x.method in UNRECOGNISED_METHODS]


def outcome(result, condition):
    return result.results[condition]["sonuc"]


class WordsTest(unittest.TestCase):
    def test_the_words_of_the_screenshot(self):
        result = read("Zucker, Magermilchpulver, Kakaobutter, Weizenstärke")
        self.assertEqual(unread(result), [])
        self.assertEqual(outcome(result, "colyak"), "Uygun değil")
        self.assertEqual(outcome(result, "sut_alerjisi"), "Uygun değil")

    def test_each_language(self):
        for text in ("Zutaten: Weizenmehl, Zucker, Salz", "Ingrédients : farine de blé, sucre, sel",
                     "Ingredienti: farina di frumento, zucchero, sale", "Ingredientes: harina de trigo, azúcar, sal",
                     "Ingrediënten: tarwebloem, suiker, zout"):
            with self.subTest(text):
                result = read(text)
                self.assertEqual(unread(result), [])
                self.assertEqual(outcome(result, "colyak"), "Uygun değil")

    def test_real_packs_are_read_to_the_last_word(self):
        for text in ("Zutaten: Weizenmehl 58%, Zucker, fettarmes Kakaopulver 4,5%, Emulgator Lecithine (SOJA), Speisesalz.",
                     "Ingrédients: sucre, lait écrémé en poudre 8,7%, émulsifiants: lécithines (soja), vanilline.",
                     "Ingrediënten: suiker, cacaoboter, volle melkpoeder, emulgator (sojalecithine). Kan sporen van noten bevatten."):
            with self.subTest(text):
                self.assertEqual(unread(read(text)), [])

    def test_a_decimal_comma_does_not_split_an_ingredient(self):
        for text in ("kakao 4,5%, şeker", "kakao %4,5, şeker", "kakao %14,5, şeker"):
            self.assertEqual([m.norm for m, _ in read(text).matched], ["kakao", "şeker"])

    def test_a_turkish_word_keeps_its_meaning(self):
        # Rows of another language are asked last, so they change nothing that was read before.
        for text, concept in (("su", "en:water"), ("un", "en:flour"), ("tuz", "en:salt"), ("bal", "en:honey")):
            with self.subTest(text):
                match = DICTIONARY.match(text)
                self.assertEqual((match.concept_id, match.method), (concept, "exact"))

    def test_one_foreign_looking_word_on_a_turkish_label_is_chance(self):
        # "son" is bran in French; on a yoghurt it is the start of "son tüketim tarihi".
        result = read("Pastörize inek sütü, yoğurt kültürü. Son, tarihine kadar")
        self.assertEqual(outcome(result, "colyak"), "Doğrulanamadı")
        self.assertIn("Son", unread(result))

    def test_the_service_applies_the_same_language_rule(self):
        # The API reads through a bounded view of the dictionary; the rule must hold there too.
        view = bounded(DICTIONARY).for_label(["inek sütü", "son"])
        self.assertEqual(view.match("son").concept_id, "")
        self.assertEqual(bounded(DICTIONARY).for_label(["weizenmehl", "zucker"]).match("weizenmehl").concept_id, "en:wheat-flour")

    def test_a_misread_word_is_never_guessed_from_another_language(self):
        for word in ("Magermilchpulwer", "tadetz"):
            self.assertIn(DICTIONARY.match(word.lower()).method, UNRECOGNISED_METHODS)


class WarningTest(unittest.TestCase):
    def test_may_contain(self):
        for text in ("Zucker, Salz. Kann Spuren von Milch und Eiern enthalten.", "Sucre, sel. Peut contenir des traces de lait et d'œufs.",
                     "Sugar, salt. May contain traces of milk and eggs.", "Zucchero, sale. Può contenere tracce di latte e uova.",
                     "Azúcar, sal. Puede contener trazas de leche y huevos.", "Suiker, zout. Kan sporen van melk en eieren bevatten."):
            with self.subTest(text):
                result = read(text)
                self.assertEqual(outcome(result, "sut_alerjisi"), outcome(read("şeker, tuz. Eser miktarda süt içerebilir."), "sut_alerjisi"))
                self.assertEqual(outcome(result, "yumurta_alerjisi"), outcome(read("şeker, tuz. Eser miktarda yumurta içerebilir."), "yumurta_alerjisi"))

    def test_contains(self):
        for text in ("Zucker. Enthält Milch.", "Sugar. Contains: milk.", "Sucre. Contient du lait."):
            with self.subTest(text):
                self.assertEqual(outcome(read(text), "sut_alerjisi"), "Uygun değil")

    def test_a_denial_is_not_read_as_a_statement_and_clears_nothing(self):
        for text in ("Zucker. Enthält keine Milch.", "Sugar. Contains no milk.", "Sucre. Ne contient pas de lait.", "Zucker. Ohne Milch."):
            with self.subTest(text):
                self.assertEqual(outcome(read(text), "sut_alerjisi"), "Doğrulanamadı")

    def test_an_unread_warning_never_ends_in_a_positive_result(self):
        self.assertEqual(outcome(read("Zucker, Salz. Kann Spuren von Xqzvw enthalten."), "sut_alerjisi"), "Doğrulanamadı")


if __name__ == "__main__":
    unittest.main()
