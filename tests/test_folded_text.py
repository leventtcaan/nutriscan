"""A reader without Turkish (iOS 18) returns "Bugday Unu", "icerebilir", "Glutensiz degildir". The same label must not
come out milder than with Turkish letters."""
import json
import pathlib
import unittest

from nutriscan.matching import Dictionary
from nutriscan.pipeline import analyze, match_all
from nutriscan.rules import load_rules
from nutriscan.text import extract_claims, fold, split_label
from nutriscan.types import SEVERITY_BY_LABEL as SEVERITY

PHOTOS = json.loads((pathlib.Path(__file__).resolve().parent / "fixtures" / "ocr" / "turkcesiz_okuma.json").read_text(encoding="utf-8"))
DICTIONARY = Dictionary()
RULES = load_rules(include_drafts=True)
CONDITIONS = ["colyak", "laktoz_intoleransi", "sulfit_hassasiyeti", "fenilketonuri", "kronik_bobrek"]


def outcomes(text):
    results = analyze(text, {}, False, CONDITIONS, dictionary=DICTIONARY, rules=RULES, include_drafts=True).results
    return {condition: result["sonuc"] for condition, result in results.items()}


def coeliac(text):
    return outcomes(text)["colyak"]


def norms(mentions):
    return [m.norm for m in mentions]


class PhotoTest(unittest.TestCase):
    NOT_READ = {"yogurt.jpg"}      # the reader missed the whole ingredient list: nothing in the text names milk

    def test_no_photo_gets_a_milder_result_without_turkish(self):
        for name, reads in PHOTOS.items():
            with self.subTest(name):
                with_turkish, without = outcomes(reads["mac"]["t"]), outcomes(reads["sim"]["t"])
                self.assertNotIn("Engel bulunmadı", without.values())
                if name not in self.NOT_READ:
                    for condition in CONDITIONS:
                        self.assertGreaterEqual(SEVERITY[without[condition]], SEVERITY[with_turkish[condition]], condition)


class FoldedMatchTest(unittest.TestCase):
    def test_names(self):
        for text, concept in (("sut", "en:milk"), ("cavdar", "en:rye"), ("arpa malti", "en:malted-barley"), ("misir", "en:corn"),
                              ("bugday unu", "en:wheat-flour"), ("Yagsiz Süttozu", "en:skimmed-milk-powder"),
                              ("kabarticilar", "en:raising-agent"), ("kukurt dioksit E220", "E220")):
            with self.subTest(text):
                self.assertEqual(DICTIONARY.match(split_label(text)[0][0].norm).concept_id, concept)

    def test_it_is_reported_as_fuzzy_with_a_full_score(self):
        match = DICTIONARY.match("bugday unu")
        self.assertEqual((match.method, match.score), ("fuzzy", 1.0))
        self.assertEqual(DICTIONARY.match("buğday unu").method, "exact")

    def test_the_matched_alias_keeps_its_turkish_spelling(self):
        """The app shows it: "buğday unu", not "bugday unu"."""
        for text, alias in (("bugday unu", "buğday unu"), ("findik", "fındık"), ("kabarticilar", "kabartıcı"), ("sut", "süt"),
                            ("hindistan cevizi yagj", "hindistan cevizi yağı")):
            with self.subTest(text):
                self.assertEqual(DICTIONARY.match(text).alias, alias)

    def test_folding_does_not_bring_different_turkish_words_closer(self):
        self.assertNotEqual(DICTIONARY.match("hindistan cevizi sütü").concept_id, "en:coconut-water")
        self.assertEqual(DICTIONARY.match("arpa ürünü").method, "unknown")

    def test_a_form_shared_by_two_concepts_is_ambiguous(self):
        shared = {form: set(ids) for form, ids in DICTIONARY.folded.items() if len(set(ids)) > 1 and form not in DICTIONARY.index}
        self.assertTrue(shared)
        for form, concept_ids in shared.items():
            match = DICTIONARY.match(form)
            if match.method == "fuzzy":
                self.fail(f"{form} → {match.concept_id}, but it may be any of {concept_ids}")

    def test_an_exemption_needs_the_exempt_name_itself(self):
        self.assertEqual(coeliac("Bugday bazli glikoz surubu, tuz. Glutensiz."), "Engel bulunmadı")
        self.assertEqual(coeliac("Glikoz surubu (bugday), tuz. Glutensiz."), "Uygun değil")      # inferred: not granted

    def test_joined_items_are_split(self):
        found = [x.concept_id for _, x in match_all(DICTIONARY, split_label("Pastorize inek sutu ve yogurt kulturu")[0])]
        self.assertEqual(found, ["en:cow's-milk", "en:yogurt-culture"])


class FoldedPatternTest(unittest.TestCase):
    def test_warning_misread_by_one_or_two_letters(self):
        for verb in ("icerebilir", "içerebilr", "ierebili", "icerebilr", "Igerebilir", "ICEREBILIR", "bulunabilr"):
            with self.subTest(verb):
                mentions, may, _ = split_label(f"Pirinc unu, su. Eser miktarda sut ve findik {verb}.")
                self.assertEqual((norms(mentions), norms(may)), (["pirinc unu", "su"], ["sut", "findik"]))

    def test_other_verbs_are_not_warnings(self):
        for verb in ("içerir", "içermez", "verebilir", "icerir", "içindedir"):
            with self.subTest(verb):
                self.assertEqual(split_label(f"Su. Süt {verb}.")[1], [])

    def test_declaration_and_negation(self):
        self.assertEqual(coeliac("Misir unu, tuz. Gluten icerir."), "Uygun değil")
        self.assertEqual(coeliac("Misir unu, tuz. GLUTENSIZ."), "Engel bulunmadı")
        for text in ("Misir unu, tuz. Glutensiz degildir.", "MISIR UNU, TUZ. GLUTENSIZ DEGILDIR."):
            with self.subTest(text):
                self.assertEqual([c.negated for c in extract_claims(text)], [True])
                self.assertNotEqual(coeliac(text), "Engel bulunmadı")

    def test_a_misread_claim_is_never_accepted(self):
        for claim in ("Glutensi", "Glutenslz", "Glutensız1", "Glutenaiz"):
            with self.subTest(claim):
                self.assertEqual(extract_claims(f"Misir unu, tuz. {claim}."), [])
                self.assertNotEqual(coeliac(f"Mısır unu, tuz. {claim}."), "Engel bulunmadı")

    def test_storage_note(self):
        mentions, _, _ = split_label("Su, tuz. Serin ve kuru yerde muhafaza ediniz. Serin yerde saklayiniz.")
        self.assertEqual([m.norm for m, _ in match_all(DICTIONARY, mentions)], ["su", "tuz"])

    def test_fold(self):
        self.assertEqual(fold("çğıöşü"), "cgiosu")


if __name__ == "__main__":
    unittest.main()
