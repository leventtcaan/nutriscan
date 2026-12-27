"""A fuzzy reading is a guess: it may raise a result, never support a positive one or an exemption (D11).
The search behind it is fast, and must give exactly what difflib gives."""
import difflib
import json
import pathlib
import random
import unittest

from api_fixtures import client, reviewed_rows
from nutriscan.matching import Dictionary
from nutriscan.matching.closest import ClosestAlias
from nutriscan.pipeline import analyze
from nutriscan.rules import load_rules

DICTIONARY = Dictionary()
RULES = load_rules(include_drafts=True)
GOLDEN = pathlib.Path(__file__).resolve().parent / "golden" / "prototype_v0.json"


def outcome(text, condition="colyak"):
    return analyze(text, {}, False, [condition], dictionary=DICTIONARY, rules=RULES, include_drafts=True).results[condition]["sonuc"]


class ShortWordTest(unittest.TestCase):
    def test_a_short_word_is_never_guessed(self):
        for text in ("eker", "sul", "tuzz", "baly", "mısıt", "unu"):
            with self.subTest(text):
                self.assertNotEqual((DICTIONARY.match(text).method, DICTIONARY.match(text).score < 1), ("fuzzy", True))

    def test_a_short_word_without_turkish_letters_is_still_read(self):
        self.assertEqual((DICTIONARY.match("sut").concept_id, DICTIONARY.match("seker").concept_id), ("en:milk", "en:sugar"))

    def test_an_allergen_of_six_letters_misread_by_one_is_still_caught(self):
        self.assertEqual(outcome("Su, fındık.".replace("dık", "dik"), "sert_kabuklu_alerjisi"), "Uygun değil")
        for text in ("Su. Buğda içerebilir. Glutensiz.", "Su. Buğdy içerebilir. Glutensiz."):      # one letter lost
            self.assertEqual(outcome(text), "Dikkat")
        self.assertEqual(outcome("Su, buğdaz. Glutensiz."), "Doğrulanamadı")     # below the similarity limit: unread, not cleared


class NeverPositiveTest(unittest.TestCase):
    def test_a_guess_never_supports_a_positive_result(self):
        self.assertEqual(outcome("Mısır nişastası, tuz. Glutensiz."), "Engel bulunmadı")
        self.assertEqual(DICTIONARY.match("mısır nişastasu").method, "fuzzy")
        self.assertEqual(outcome("Mısır nişastasu, tuz. Glutensiz."), "Doğrulanamadı")

    def test_a_guess_still_raises_a_result(self):
        self.assertEqual(outcome("Buğday nişastasu, tuz. Glutensiz."), "Uygun değil")
        self.assertEqual(outcome("Mısır nişastası. Glutensiz. Yer fıstığı ve buğday nişastasu içerebilir."), "Dikkat")

    def test_a_guess_opens_no_exemption(self):
        self.assertEqual(DICTIONARY.match("buğday bazlı glikoz şurubo").method, "fuzzy")
        self.assertEqual(outcome("Buğday bazlı glikoz şurubo (buğday), tuz. Glutensiz."), "Uygun değil")
        self.assertEqual(outcome("Buğday bazlı glikoz şurubo, tuz. Glutensiz."), "Doğrulanamadı")

    def test_a_guess_at_an_exempt_name_does_not_silence_the_rule(self):
        for text in ("Tam rafine soya yağl.", "Su. Tam rafine soya yağl içerebilir."):
            with self.subTest(text):
                self.assertEqual(outcome(text, "soya_alerjisi"), "Dikkat")

    def test_a_fragment_left_by_a_qualifier_stays_unread(self):
        self.assertEqual(outcome("Mısır nişastası, kurutulmuş s. Glutensiz."), "Doğrulanamadı")

    def test_folded_letters_are_not_a_guess(self):
        self.assertEqual(outcome("Misir nisastasi, tuz. Glutensiz."), "Engel bulunmadı")

    def test_a_hyphen_is_not_a_guess(self):
        for text, concept in (("gluten-free oats", "en:gluten-free-oats"), ("yer-fıstığı", "en:peanut"), ("asesulfam-k", "E950")):
            with self.subTest(text):
                match = DICTIONARY.match(text)
                self.assertEqual((match.concept_id, match.is_guess), (concept, False))

    def test_property_misspelling_an_ingredient_never_makes_a_result_positive(self):
        rng = random.Random(11)
        names = [n for n in ("mısır nişastası", "pirinç unu", "şeker", "ayçiçek yağı", "kakao yağı", "glikoz şurubu", "zeytinyağı")]
        for _ in range(60):
            name = rng.choice(names)
            i = rng.randrange(len(name))
            wrong = name[:i] + rng.choice("aeıiklmnrstuyz") + name[i + 1:]
            if wrong == name or DICTIONARY.match(wrong).method in ("exact", "plural", "e_code") or DICTIONARY.match(wrong).score == 1:
                continue
            with self.subTest(wrong):
                self.assertNotEqual(outcome(f"{wrong}, tuz. Glutensiz."), "Engel bulunmadı")

    def test_the_api_names_the_guessed_expression(self):
        c, path = client(reviewed_rows())
        self.addCleanup(path.unlink)
        body = c.post("/v1/analyses", json={"ingredients_text": "Mısır nişastasu, tuz. Glutensiz.", "conditions": ["colyak"]}).json()
        [result] = body["results"]
        self.assertEqual(result["outcome"], "UNVERIFIED")
        self.assertEqual(result["unknown_mentions"], [m["id"] for m in body["mentions"] if m["raw"] == "Mısır nişastasu"])


class ChemicalNamesTest(unittest.TestCase):
    def test_similar_names_of_other_substances(self):
        for text, concept in (("sodyum sitrat", "E331"), ("sodyum difosfat", "E450"), ("kalsiyum fosfat", "E341"), ("maltodekstrin", "en:maltodextrin"),
                              ("elma suyu konsantresi", "en:concentrated-apple-juice"), ("mantar", "en:mushroom"), ("yağlı süt tozu", "en:milk-powder")):
            with self.subTest(text):
                match = DICTIONARY.match(text)
                self.assertEqual((match.concept_id, match.method), (concept, "exact"))


class DecisionsTest(unittest.TestCase):
    def test_plain_flour_and_the_like_count_as_wheat(self):
        for name in ("Un", "Kepek", "Şehriye", "Kadayıf"):
            with self.subTest(name):
                self.assertEqual(outcome(f"{name}, tuz. Glutensiz."), "Uygun değil")
        for name in ("Mısır unu", "Pirinç unu", "Nohut unu"):
            with self.subTest(name):
                self.assertEqual(outcome(f"{name}, tuz. Glutensiz."), "Engel bulunmadı")

    def test_soy_oil_is_caution_unless_fully_refined(self):
        for text, expected in (("Soya yağı.", "Dikkat"), ("Rafine soya yağı.", "Dikkat"), ("hydrogenated soybean oil", "Dikkat"),
                               ("Tam rafine soya yağı.", "Doğrulanamadı"), ("Soya yağı, soya unu.", "Uygun değil"),
                               ("Su. Soya yağı içerebilir.", "Dikkat")):
            with self.subTest(text):
                self.assertEqual(outcome(text, "soya_alerjisi"), expected)

    def test_coffee_whitener_stays_unread(self):
        self.assertEqual(DICTIONARY.match("kahve beyazlatıcısı").method, "unknown")


class SameAsDifflibTest(unittest.TestCase):
    def test_closest_alias_equals_get_close_matches(self):
        keys = DICTIONARY.keys_tr[::3] + DICTIONARY.keys_all[::9]
        index = ClosestAlias(keys, DICTIONARY.fuzzy_cutoff)
        rng = random.Random(5)
        golden = json.loads(GOLDEN.read_text(encoding="utf-8"))
        queries = [m[1] for case in golden for m in case["mentions"]]
        queries = rng.sample(queries, 60) + [k[:3] + "z" + k[4:] for k in rng.sample(keys, 60)] + ["", "a", "zxqv" * 60]
        for query in queries:
            with self.subTest(query[:60]):
                expected = difflib.get_close_matches(query, keys, n=1, cutoff=DICTIONARY.fuzzy_cutoff)
                self.assertEqual(index.find(query), expected[0] if expected else None)


if __name__ == "__main__":
    unittest.main()
