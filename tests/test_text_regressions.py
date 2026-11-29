"""Text splitting and dictionary regressions from the audit (docs/tasarim/00-denetim-raporu.md §A; issue #10).

Codes A5, A6, A8, A9, A10 are the audit's findings; docs/tasarim/05-esleme-hatti.md §2–§3 is the expected behaviour.
"""
import pathlib
import re
import tempfile
import tomllib
import unittest
from unittest import mock

from nutriscan import config
from nutriscan import text as text_module
from nutriscan.matching import Dictionary, Match
from nutriscan.pipeline import analyze
from nutriscan.rules import evaluate
from nutriscan.text import extract_claims, split_label
from rule_fixture import copy_data_with_fixture, fixture_rules

D, RULES = Dictionary(), fixture_rules()
SERVICE = pathlib.Path(__file__).resolve().parents[1] / "service" / "nutriscan"


def norms(mentions):
    return [m.norm for m in mentions]


class AuditRegressionTests(unittest.TestCase):
    def test_a5_may_contain_in_mid_list_covers_only_its_own_item(self):
        mentions, may, _ = split_label("İçindekiler: buğday unu, şeker, süt içerebilir")
        self.assertEqual(norms(mentions), ["buğday unu", "şeker"])
        self.assertEqual(norms(may), ["süt"])

    def test_a6_negated_claim_is_negated(self):
        claims = extract_claims("İçindekiler: tuz. Glutensiz değildir.")
        self.assertEqual([(c.code, c.negated) for c in claims], [("gluten_free", True)])

    def test_a8_unknown_e_code_does_not_fuzzy_match(self):
        self.assertEqual(D.match("e9999").method, "unknown")

    def test_a9_decomposed_capital_dotted_i_header(self):
        mentions, _, _ = split_label("İÇİNDEKİLER: tuz")
        self.assertEqual(norms(mentions), ["tuz"])

    def test_a10_ascii_header(self):
        mentions, _, _ = split_label("ICINDEKILER: tuz")
        self.assertEqual(norms(mentions), ["tuz"])

    def test_alias_with_two_concepts_is_ambiguous(self):
        x = D.match("karoten")
        self.assertEqual((x.method, x.concept_id), ("ambiguous", ""))
        self.assertEqual(sorted(x.candidates), ["E160A", "en:carotene"])


class SafetyTests(unittest.TestCase):
    """What the fixes above must not break: uncertainty only raises risk (red line 3)."""

    def colyak(self, text):
        return analyze(text, {"sekerler_g_100": None, "tuz_g_100": None}, False, ["colyak"],
                       dictionary=D, rules=RULES, include_drafts=True).results["colyak"]["sonuc"]

    def test_ambiguous_mention_counts_as_unrecognised(self):
        self.assertEqual(self.colyak("İçindekiler: tuz, karoten. Glutensiz."), "Doğrulanamadı")

    def test_negated_gluten_free_claim_never_clears_the_label(self):
        self.assertNotEqual(self.colyak("İçindekiler: tuz. Glutensiz değildir."), "Engel bulunmadı")

    def test_positive_claim_still_leaves_the_ingredient_list(self):
        mentions, _, full = split_label("İçindekiler: mısır unu, tuz. Glutensiz.")
        self.assertEqual(norms(mentions), ["mısır unu", "tuz"])
        self.assertIn("glutensiz", full)
        self.assertEqual([(c.code, c.negated) for c in extract_claims("İçindekiler: mısır unu. Glutensiz.")],
                         [("gluten_free", False)])

    def test_may_contain_sentence_covers_every_listed_item(self):
        mentions, may, _ = split_label("İçindekiler: şeker, tuz. Süt, fındık ve yer fıstığı içerebilir.")
        self.assertEqual(norms(mentions), ["şeker", "tuz"])
        self.assertEqual(norms(may), ["süt", "fındık", "yer fıstığı"])

    def test_text_after_may_contain_in_the_same_sentence_stays_an_ingredient(self):
        mentions, may, _ = split_label("İçindekiler: şeker, süt içerebilir, tuz")
        self.assertEqual(norms(mentions), ["şeker", "tuz"])
        self.assertEqual(norms(may), ["süt"])

    def test_text_after_may_contain_is_never_dropped(self):
        # review finding: the trailing negated claim was cut off, CEL-03 then read "glutensiz" from the full text
        text = "İçindekiler: tuz, süt içerebilir\nGlutensiz değildir."
        self.assertNotEqual(self.colyak(text), "Engel bulunmadı")
        self.assertIn("glutensiz değildir", norms(split_label(text)[0]))

    def test_ambiguous_mention_whose_every_candidate_is_a_target_still_hits(self):
        # "atta" → en:atta | en:whole-wheat-flour: both are wheat, so ambiguity cannot lower the outcome
        self.assertEqual(self.colyak("İçindekiler: atta, tuz."), "Uygun değil")
        self.assertEqual(self.colyak("İçindekiler: tuz. Atta içerebilir. Glutensiz."), "Dikkat")

    def test_ambiguous_mention_with_one_wheat_candidate_is_uncertain_not_a_hit(self):
        # no alias in the data does this today; a guess between wheat and sugar must not decide the outcome (red line 1)
        mentions, may, full = split_label("İçindekiler: x, tuz. Glutensiz.")
        guess = Match(method="ambiguous", alias="x", candidates=["en:sugar", "en:wheat-flour"])
        matched = [(mentions[0], guess), (mentions[1], D.match("tuz"))]
        result = evaluate(D, matched, [], full, {}, False, ["colyak"], RULES)["colyak"]["sonuc"]
        self.assertEqual(result, "Doğrulanamadı")

    def test_ambiguous_may_contain_mention_counts_as_unrecognised(self):
        self.assertEqual(self.colyak("İçindekiler: tuz. Karoten içerebilir. Glutensiz."), "Doğrulanamadı")

    def test_may_contain_inside_parentheses_keeps_the_sub_ingredients(self):
        self.assertEqual(self.colyak("İçindekiler: şeker, çikolata (buğday unu, süt içerebilir). Glutensiz."), "Uygun değil")

    def test_abbreviation_inside_parentheses_does_not_end_the_ingredient_list(self):
        for text in ("Su, kakao (min. %30), buğday unu, tuz, süt içerebilir.",
                     "Su, şeker, aroma verici (örn. vanilin), buğday unu, tuz, süt içerebilir."):
            with self.subTest(text=text):
                mentions, may, _ = split_label(text)
                self.assertIn("buğday unu", norms(mentions))
                self.assertEqual(norms(may), ["süt"])
                self.assertEqual(self.colyak(text), "Uygun değil")

    def test_unclosed_parenthesis_does_not_swallow_the_next_sentence(self):
        _, may, _ = split_label("İçindekiler: kakao (yağı, şeker. Süt içerebilir.")
        self.assertEqual(norms(may), ["süt"])

    def test_stray_closing_parenthesis_does_not_swallow_a_warning(self):
        _, may, _ = split_label("İçindekiler: şeker, kakao (min. %30, buğday unu. Süt içerebilir. 1) Saklama koşulları.")
        self.assertEqual(norms(may), ["süt"])

    def test_long_label_splits_in_linear_time(self):
        """Four times the text must not take ~16 times as long (quadratic); compared, not timed, so CI speed is moot."""
        import time

        def seconds(n):
            text = "İçindekiler: çikolata [" + "Aroma (v). Kakao (w), " * n + "tuz]. Süt içerebilir."
            runs = []
            for _ in range(3):
                started = time.perf_counter()
                split_label(text)
                runs.append(time.perf_counter() - started)
            return min(runs)

        self.assertLess(seconds(1600) / seconds(400), 8)

    def test_warning_left_inside_an_ingredient_is_still_a_warning(self):
        """Safety net: whatever structure OCR leaves, a "X içerebilir" inside a mention also yields X as may-contain."""
        for text in ("içindekiler: şeker (kakao (min. %30). süt içerebilir.) buğday unu.",
                     "İçindekiler: şeker, çikolata (buğday unu, süt içerebilir). Glutensiz."):
            with self.subTest(text=text):
                _, may, _ = split_label(text)
                self.assertIn("süt", norms(may))
                result = analyze(text, {"sekerler_g_100": None, "tuz_g_100": None}, False, ["laktoz_intoleransi"],
                                 dictionary=D, rules=RULES, include_drafts=True).results["laktoz_intoleransi"]["sonuc"]
                self.assertIn(result, ("Dikkat", "Uygun değil"))

    def test_sentence_inside_a_bracketed_sub_list_still_splits(self):
        mentions, _, _ = split_label("İçindekiler: çikolata [şeker, aroma verici (vanilin). Kakao en az %53'tür.], tuz.")
        self.assertEqual(norms(mentions[0].children), ["şeker", "aroma verici", "kakao en az tür"])
        self.assertEqual(norms(mentions[0].children[1].children), ["vanilin"])

    def test_trace_prefix_inside_parentheses_does_not_scope_the_warning(self):
        _, may, _ = split_label("İçindekiler: tuz. Süt (eser miktarda kakao), fındık içerebilir.")
        self.assertEqual(norms(may), ["süt", "fındık"])
        self.assertEqual(norms(may[0].children), ["eser miktarda kakao"])

    def test_second_warning_in_a_sentence_covers_only_its_own_clause(self):
        mentions, may, _ = split_label("İçindekiler: tuz. Süt içerebilir; buğday unu içerir; fındık içerebilir.")
        self.assertEqual(norms(mentions), ["tuz", "buğday unu"])
        self.assertEqual(norms(may), ["süt", "fındık"])

    def test_negated_claim_with_punctuation_is_still_negated(self):
        self.assertNotIn("glutensiz", split_label("İçindekiler: tuz. GLUTENSİZ — DEĞİLDİR.")[2])

    def test_negated_claim_anywhere_never_reaches_the_claim_rule(self):
        self.assertNotEqual(self.colyak("Tuz. GLUTENSI\u0307Z DEĞİLDİR; süt içerebilir."), "Engel bulunmadı")
        for text in ("İçindekiler: tuz. Glutensiz değildir.", "İçindekiler: tuz, mısır (glutensiz değil)."):
            with self.subTest(text=text):
                self.assertNotIn("glutensiz", split_label(text)[2])
        self.assertIn("glutensiz", split_label("İçindekiler: tuz. Glutensiz.")[2])

    def test_roman_numeral_variant_of_a_known_e_code(self):
        for raw, code in (("e 341 ii", "E341"), ("e341ii", "E341"), ("e341(ii)", "E341"), ("e450 v", "E450"),
                          ("e450 vi", "E450")):
            with self.subTest(raw=raw):
                self.assertEqual((D.match(raw).method, D.match(raw).concept_id), ("e_code", code))

    def test_known_e_code_still_matches(self):
        self.assertEqual((D.match("e 102").method, D.match("e 102").concept_id), ("e_code", "E102"))


class PatternFileTests(unittest.TestCase):
    """Turkish words live in data/sozluk/dil_kaliplari.toml, not in code (audit C6)."""

    def test_pattern_file_is_read_from_the_data_dir(self):
        path = config.data_dir() / "sozluk" / "dil_kaliplari.toml"
        with open(path, "rb") as f:
            patterns = tomllib.load(f)
        self.assertIn("gluten_free", patterns["claims"])

    def test_no_turkish_word_lists_in_code(self):
        for name in ("text.py", "matching/lexical.py"):
            code = (SERVICE / name).read_text(encoding="utf-8")
            code = re.sub(r'"""[\s\S]*?"""', "", code)           # docstrings may name examples
            code = "\n".join(line.split("#", 1)[0] for line in code.splitlines())   # so may comments
            for word in ("içerebilir", "bulunabilir", "glutensiz", "laktozsuz", "eser miktarda", "içindekiler", "bileşenler",
                         "ler|lar", "değil", "veya"):
                with self.subTest(file=name, word=word):
                    self.assertNotIn(word, code)

    def test_a_changed_pattern_file_changes_the_split(self):
        """The file is really used: a new may-contain verb in a copied data dir takes effect."""
        with tempfile.TemporaryDirectory() as tmp:
            data = copy_data_with_fixture(pathlib.Path(tmp))
            path = data / "sozluk" / "dil_kaliplari.toml"
            text = path.read_text(encoding="utf-8")
            path.write_text(text.replace('"bulunabilir"', '"bulunabilir", "barındırabilir"', 1), encoding="utf-8")
            try:
                with mock.patch.dict("os.environ", {"NUTRISCAN_DATA_DIR": str(data)}):
                    text_module.reload_patterns()
                    _, may, _ = split_label("İçindekiler: şeker. Süt barındırabilir.")
            finally:
                text_module.reload_patterns()      # back to the repository's file for the other tests
            self.assertEqual(norms(may), ["süt"])


if __name__ == "__main__":
    unittest.main()
