"""Label text as a phone or an OCR service really returns it: line breaks inside lists, words hyphenated at a line end,
brackets and commas that got lost. The product's draft rows are switched on here only to read the outcome."""
import json
import pathlib
import unittest

from nutriscan.matching import Dictionary
from nutriscan.pipeline import analyze, match_all
from nutriscan.rules import load_rules
from nutriscan.text import extract_claims, flatten, split_label

ROOT = pathlib.Path(__file__).resolve().parents[1]
GOFRET = (ROOT / "tests" / "fixtures" / "ocr" / "gofret_apple_vision.txt").read_text(encoding="utf-8")   # verbatim, errors kept
CLOUD_VISION = ROOT / "app" / "experiments" / "google-cloud-vision" / "results" / "json"
DICTIONARY = Dictionary()
RULES = load_rules(include_drafts=True)


def run(text, *conditions):
    return analyze(text, {}, False, list(conditions), dictionary=DICTIONARY, rules=RULES, include_drafts=True)


def outcome(text, condition):
    return run(text, condition).results[condition]["sonuc"]


def read(text):
    """[(normalised mention, concept or method)] for the ingredient mentions."""
    return [(m.norm, x.concept_id or x.method) for m, x in match_all(DICTIONARY, split_label(text)[0])]


def concepts(text):
    return [concept for _, concept in read(text)]


class AppleVisionLabelTest(unittest.TestCase):
    def test_wafer_label_outcomes(self):
        self.assertEqual(outcome(GOFRET, "colyak"), "Uygun değil")
        self.assertEqual(outcome(GOFRET, "laktoz_intoleransi"), "Dikkat")

    def test_wafer_reason_names_the_wheat(self):
        reason = run(GOFRET, "colyak").results["colyak"]["kurallar"][0]
        self.assertEqual(reason["kural_id"], "CEL-01")
        self.assertIn("Buğday Unu", reason["neden"])

    def test_wafer_ingredients_are_read_one_by_one(self):
        found = concepts(GOFRET)
        for concept in ("en:wheat-flour", "en:gluten", "en:skimmed-milk-powder", "en:whey-powder", "en:peanut",
                        "en:coconut-oil", "en:fat-reduced-cocoa-powder"):
            with self.subTest(concept):
                self.assertIn(concept, found)
        self.assertEqual([m.norm for m in split_label(GOFRET)[1]], ["antep fistığı", "badem", "fındık", "soya ürünü", "susam"])


class CloudVisionLabelTest(unittest.TestCase):
    """The food labels of the 20-photo trial (#28) whose ingredient list is in the picture."""

    EXPECTED = {
        "resim_2": ("Uygun değil", "Dikkat"), "resim_3": ("Uygun değil", "Dikkat"), "resim_9": ("Uygun değil", "Dikkat"),
        "resim_11": ("Uygun değil", "Dikkat"), "resim_16": ("Uygun değil", "Dikkat"),
        "resim_14": ("Uygun değil", "Doğrulanamadı"), "resim_20": ("Doğrulanamadı", "Dikkat"),
        "resim_1": ("Doğrulanamadı", "Doğrulanamadı"), "resim_5": ("Doğrulanamadı", "Doğrulanamadı"),
        "resim_19": ("Doğrulanamadı", "Doğrulanamadı"),
    }

    def test_outcomes(self):
        for name, (coeliac, lactose) in self.EXPECTED.items():
            text = json.loads((CLOUD_VISION / f"{name}.json").read_text(encoding="utf-8"))["text"]
            with self.subTest(name):
                results = run(text, "colyak", "laktoz_intoleransi").results
                self.assertEqual((results["colyak"]["sonuc"], results["laktoz_intoleransi"]["sonuc"]), (coeliac, lactose))


class LineBreakTest(unittest.TestCase):
    def test_a_list_in_parentheses_may_span_lines(self):
        self.assertEqual(concepts("Krema (şeker, süt\ntozu, tuz), su")[1:], ["en:sugar", "en:milk-powder", "en:salt", "en:water"])

    def test_a_word_hyphenated_at_the_line_end_is_joined(self):
        self.assertEqual(concepts("Şeker, buğ-\nday unu, tuz"), ["en:sugar", "en:wheat-flour", "en:salt"])
        self.assertEqual(concepts("ŞEKER, BUĞ-\nDAY UNU"), ["en:sugar", "en:wheat-flour"])

    def test_a_hyphen_that_belongs_to_the_text_stays(self):
        self.assertEqual(concepts("Yağ Asitlerinin Mono-\nve Digliseritleri, tuz"), ["E471", "en:salt"])

    def test_a_hyphenated_negation_never_reads_as_a_claim(self):
        text = "Mısır unu. Glutensiz de-\nğildir."
        self.assertEqual([(c.code, c.negated) for c in extract_claims(text)], [("gluten_free", True)])
        self.assertNotEqual(outcome(text, "colyak"), "Engel bulunmadı")

    def test_a_comma_lost_at_the_line_end(self):
        self.assertEqual(concepts("Tuz, buğday unu\nhindistan cevizi yağı"), ["en:salt", "en:wheat-flour", "en:coconut-oil"])
        self.assertEqual(outcome("Mısır unu, buğday unu\nGluten içerir", "colyak"), "Uygun değil")

    def test_an_ingredient_wrapped_over_two_lines_stays_whole(self):
        self.assertEqual(read("Şeker, yağsız\nsüt tozu"), [("şeker", "en:sugar"), ("yağsız süt tozu", "en:skimmed-milk-powder")])


class WarningAfterALostPeriodTest(unittest.TestCase):
    def test_the_line_before_a_warning_stays_an_ingredient(self):
        for text in ("Buğday unu\nSüt içerebilir.", "Bugday unu\nSut icerebilir.", "Tuz, buğday unu\nSüt içerebilir."):
            with self.subTest(text):
                self.assertEqual(outcome(text, "colyak"), "Uygun değil")
                self.assertEqual(outcome(text, "laktoz_intoleransi"), "Dikkat")

    def test_a_wrapped_warning_is_still_only_a_warning(self):
        for text in ("Su, tuz. Yer\nfıstığı içerebilir.", "Su, tuz. Susam ve yer\nfıstığı içerebilir.", "Su. Yer fıstığı,\nsusam içerebilir.",
                     "Su. Eser miktarda yer fıstığı\nsusam içerebilir."):
            with self.subTest(text):
                self.assertEqual(outcome(text, "yer_fistigi_alerjisi"), "Dikkat")


class BracketTest(unittest.TestCase):
    def test_a_lost_closing_bracket_does_not_hide_the_list(self):
        self.assertEqual(outcome("Mısır, çeşni [peynir altı suyu tozu (süt, buğday unu (gluten), tuz", "colyak"), "Uygun değil")

    def test_text_after_a_closed_bracket_is_an_item_of_its_own(self):
        self.assertEqual(concepts("Bitkisel yağ (palm)\nbuğday unu, tuz"),
                         ["en:vegetable-oil", "en:palm", "en:wheat-flour", "en:salt"])
        self.assertEqual(read("Bitkisel yağ (palm) değişen miktarlarda")[-1], ("değişen miktarlarda", "unknown"))

    def test_a_class_after_the_bracket_keeps_its_member(self):
        self.assertEqual(concepts("Bitkisel yağ (palm) emülgatör: lesitin (soya), tuz"),
                         ["en:vegetable-oil", "en:palm", "en:emulsifier", "E322", "en:soya", "en:salt"])

    def test_a_conjunction_after_the_bracket_joins_the_next_item(self):
        self.assertEqual(concepts("Şeker (S)* veya buğday unu"), ["en:sugar", "noise", "en:wheat-flour"])

    def test_a_percentage_after_the_bracket_is_not_an_item(self):
        self.assertEqual(concepts("Bitkisel yağ (palm) %15, tuz"), ["en:vegetable-oil", "en:palm", "en:salt"])

    def test_two_brackets_belong_to_the_same_head(self):
        mentions = split_label("Glikoz şurubu (buğday) (mısır)")[0]
        self.assertEqual([m.norm for m in flatten(mentions)], ["glikoz şurubu", "buğday", "mısır"])

    def test_a_declaration_after_the_bracket_stays_a_declaration(self):
        [mention] = split_label("Süt (inek) içerir")[0]
        self.assertEqual((mention.norm, mention.declared), ("süt", True))

    def test_an_allergen_declared_after_a_closed_bracket_is_kept(self):
        for text in ("Mısır (tuz) ve buğday unu içerir. Glutensiz.", "Mısır (tuz) buğday unu içerir. Glutensiz."):
            with self.subTest(text):
                self.assertEqual(outcome(text, "colyak"), "Uygun değil")

    def test_a_warning_after_a_nested_bracket_stays_a_warning(self):
        text = "Mısır, çeşni (aroma (buğday) içerebilir)."
        self.assertEqual([m.norm for m in flatten(split_label(text)[1])], ["aroma", "buğday"])
        self.assertEqual(outcome(text, "colyak"), "Dikkat")

    def test_many_brackets_do_not_exhaust_the_stack(self):
        self.assertEqual(len(split_label("a (b) " * 1300)[0]), 1300)


class UnreadWarningTest(unittest.TestCase):
    """OCR can garble the one word a warning is about, so an unread warning takes back a positive result (D3)."""

    def test_an_unread_warning_takes_back_a_positive_result(self):
        self.assertEqual(outcome("Pirinç unu, su. Glutensiz.", "colyak"), "Engel bulunmadı")
        text = "Pirinç unu, su. Glutensiz. Eser miktarda buğdaz xx içerebilir."
        result = run(text, "colyak").results["colyak"]
        self.assertEqual(result["sonuc"], "Doğrulanamadı")
        self.assertIn("buğdaz xx", result["kurallar"][-1]["neden"])

    def test_a_read_warning_about_something_else_does_not(self):
        self.assertEqual(outcome("Pirinç unu, su. Glutensiz. Eser miktarda susam içerebilir.", "colyak"), "Engel bulunmadı")

    def test_every_other_result_stays_the_same(self):
        for base, condition in (("Buğday unu, su.", "colyak"), ("Pirinç unu, su. Yulaf içerebilir.", "colyak"),
                                ("Süt, su.", "laktoz_intoleransi"), ("Pirinç unu, su.", "colyak"), ("Su.", "laktoz_intoleransi"),
                                ("Su, E951.", "fenilketonuri"), ("Su, E220.", "sulfit_hassasiyeti")):
            with self.subTest(base=base, condition=condition):
                before = run(base, condition).results[condition]
                self.assertEqual(run(f"{base} Eser miktarda buğdaz xx içerebilir.", condition).results[condition], before)


class SpellingTest(unittest.TestCase):
    def test_name_with_its_own_e_number(self):
        for text, concept in (("aspartam E951", "E951"), ("Kükürt dioksit E220", "E220"), ("E 951 aspartam", "E951"),
                              ("Kükürt dioksit E 220", "E220"), ("sitrik asit E-330", "E330")):
            with self.subTest(text):
                self.assertEqual(concepts(text), [concept])

    def test_name_with_another_e_number_keeps_both(self):
        self.assertEqual(concepts("süt tozu E951"), ["en:milk-powder", "E951"])
        self.assertEqual(concepts("süt tozu E 220"), ["en:milk-powder", "E220"])
        self.assertEqual(concepts("zxqv E951"), ["unknown", "E951"])           # the unread part stays unread (red line 3)
        self.assertEqual(concepts("sodyum metabisülfit E250"), ["E223", "E250"])

    def test_vitamin_e_amount_is_not_an_e_number(self):
        self.assertNotIn("E100", concepts("vitamin e 100 mg"))

    def test_named_e_number_reaches_its_rule(self):
        self.assertEqual(run("Su, aspartam E951", "fenilketonuri").results["fenilketonuri"]["kurallar"][0]["kural_id"], "PKU-01")
        self.assertEqual(outcome("Üzüm, kükürt dioksit E220", "sulfit_hassasiyeti"), "Dikkat")

    def test_two_ingredients_joined_by_and(self):
        self.assertEqual(read("Pastörize inek sütü ve yoğurt kültürü"),
                         [("pastörize inek sütü", "en:cow's-milk"), ("yoğurt kültürü", "en:yogurt-culture")])
        self.assertEqual(concepts("zxqv ve buğday unu"), ["unknown", "en:wheat-flour"])

    def test_a_name_that_contains_and_stays_whole(self):
        for text in ("mono ve digliseritler", "Yağ asitlerinin mono- ve digliseritleri"):
            with self.subTest(text):
                self.assertEqual(concepts(text), ["E471"])
        self.assertEqual(read("zxqv ve qwxz"), [("zxqv ve qwxz", "unknown")])

    def test_a_warning_or_a_negated_claim_is_not_split_into_ingredients(self):
        self.assertNotIn("en:milk", concepts("Şeker (kakao, süt ve soya içerebilir)"))

    def test_a_denied_ingredient_is_not_reported_as_present(self):
        for text, condition in (("Su, buğday unu veya süt tozu içermez.", "colyak"), ("Su, E220 içermez.", "sulfit_hassasiyeti"),
                                ("Su, buğday unu (gluten) içermez.", "colyak"), ("Su, tuz (deniz) ve buğday unu içermez", "colyak")):
            with self.subTest(text):
                self.assertEqual(outcome(text, condition), "Doğrulanamadı")

    def test_split_mentions_keep_the_sub_ingredients_and_the_raw_text(self):
        result = run("Şeker, İnek Sütü ve Glikoz Şurubu (buğday)", "colyak")
        self.assertEqual([m.raw for m, _ in result.matched], ["Şeker", "İnek Sütü", "Glikoz Şurubu", "buğday"])
        self.assertEqual(result.matched[2][0].children, [result.matched[3][0]])

    def test_gluten_free_oats_in_turkish(self):
        for text, concept in (("Glutensiz yulaf", "en:gluten-free-oats"), ("glutensiz yulaflı", "en:gluten-free-oats"),
                              ("glutensiz yulaf ezmesi", "en:gluten-free-oat-flakes"),
                              ("glutensiz yulaf unu", "en:gluten-free-oat-flour")):
            with self.subTest(text):
                self.assertEqual(concepts(text), [concept])
                self.assertEqual(outcome(f"{text}, tuz", "colyak"), "Dikkat")

    def test_oats_with_gluten_never_read_as_gluten_free(self):
        self.assertEqual(outcome("Glutenli yulaf, tuz", "colyak"), "Uygun değil")

    def test_gluten_declaration_sentence(self):
        self.assertEqual(outcome("İçindekiler: mısır, tuz.\nGluten İçerir.", "colyak"), "Uygun değil")

    def test_ascorbic_acid_is_not_read_as_sorbic_acid(self):
        self.assertEqual(concepts("askorbik asit"), ["E300"])

    def test_other_trace_warnings(self):
        for prefix in ("iz miktarda", "eser miktarlarda", "Eser miktarda"):
            with self.subTest(prefix):
                self.assertEqual([m.norm for m in split_label(f"Su, tuz. {prefix} yumurta içerebilir.")[1]], ["yumurta"])

    def test_a_qualifier_does_not_hide_the_ingredient(self):
        for text, concept in (("değişen miktarlarda palm", "en:palm"), ("kurutulmuş öğütülmüş soğan", "en:onion"),
                              ("degisen miktarlarda aycicek", "en:sunflower"), ("kurutulmuş glukoz şurubu", "en:glucose-syrup")):
            with self.subTest(text):
                self.assertEqual(concepts(text), [concept])
        self.assertEqual(concepts("kurutulmuş zxqv"), ["unknown"])
        self.assertEqual(concepts("Bitkisel yağ (palm) değişen miktarlarda")[-1], "unknown")

    def test_lactic_acid(self):
        self.assertEqual((concepts("laktik asit"), concepts("E270")), (["E270"], ["E270"]))

    def test_product_notes_are_not_ingredients(self):
        for note in ("Tavsiye edilen tüketim tarihi", "TETT ve parti numarası ambalajın üzerindedir", "Doğrudan güneş ışığına maruz bırakmayınız"):
            with self.subTest(note):
                self.assertEqual(concepts(f"Su, tuz. {note}."), ["en:water", "en:salt"])

    def test_nut_mix_names(self):
        for text, concept in (("İç Badem", "en:almond"), ("İç Fındık", "en:hazelnut-kernel"), ("Kabak Çekirdeği", "en:pumpkin-seed"),
                              ("Sarı Leblebi", "en:chickpea"), ("Beyaz Leblebi", "en:chickpea"), ("İç Yer Fıstığı", "en:peanut")):
            with self.subTest(text):
                self.assertEqual(concepts(text), [concept])


if __name__ == "__main__":
    unittest.main()
