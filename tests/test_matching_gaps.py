"""Issue #51: three matching and splitting gaps that the rule-engine fix (#9) made visible.

1. "glikoz şurubu (buğday)": a head whose one sub-ingredient names its source binds to the specific dictionary concept
   ("wheat" + "glucose syrup" → en:wheat-glucose-syrup), so the regulation's exemption applies (audit A11).
2. Milk expressions from real labels that matched nothing (team aliases, drafts awaiting two reviewers).
3. A header in the middle of the first sentence and storage instructions after the list are not ingredients.
Every step either keeps today's behaviour or follows what the label states; none hides an ingredient (red line 3).
"""
import unittest

from nutriscan.matching import Dictionary
from nutriscan.pipeline import analyze, match_all
from nutriscan.text import flatten, split_label
from rule_fixture import fixture_rules

DICTIONARY = Dictionary()


def head_match(text):
    mentions, _, _ = split_label(text)
    return {m.norm: x for m, x in match_all(DICTIONARY, mentions)}


def outcome(text, condition):
    return analyze(text, {}, False, [condition], rules=fixture_rules(), include_drafts=True).results[condition]["sonuc"]


class SourceSpecialisationTest(unittest.TestCase):
    def test_head_with_its_source_binds_to_the_specific_concept(self):
        m = head_match("glikoz şurubu (buğday), şeker")
        self.assertEqual(m["glikoz şurubu"].concept_id, "en:wheat-glucose-syrup")
        self.assertEqual(m["glikoz şurubu"].method, "exact")              # the head's own step stays visible
        self.assertEqual(m["buğday"].concept_id, "en:wheat")              # the sub-ingredient is still matched

    def test_same_rule_works_for_other_heads(self):
        self.assertEqual(head_match("nişasta (mısır)")["nişasta"].concept_id, "en:corn-starch")

    def test_only_a_certain_head_is_specialised(self):
        """Specialising can open an exemption, so a fuzzy head ("glikoz şurubuu") is not specialised."""
        m = head_match("glikoz şurubuu (buğday)")["glikoz şurubuu"]
        self.assertEqual(m.method, "fuzzy")
        self.assertEqual(m.concept_id, "en:glucose-syrup")

    def test_two_sources_keep_the_generic_concept(self):
        """"(buğday, mısır)": which syrup is it? Stay generic; the wheat child keeps the coeliac rule firing."""
        self.assertEqual(head_match("glikoz şurubu (buğday, mısır)")["glikoz şurubu"].concept_id, "en:glucose-syrup")

    def test_no_specific_concept_keeps_the_head(self):
        self.assertEqual(head_match("şeker (buğday)")["şeker"].concept_id, "en:sugar")

    def test_one_unread_source_among_two_keeps_the_generic_concept(self):
        self.assertEqual(head_match("glikoz şurubu (buğday, zxqv)")["glikoz şurubu"].concept_id, "en:glucose-syrup")

    def test_two_specific_concepts_with_the_same_name_keep_the_head(self):
        """If the dictionary has two "wheat glucose syrup" children, choosing one would be a guess."""
        import csv, pathlib, shutil, tempfile
        from nutriscan import config
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp)
            shutil.copytree(config.data_dir() / "config", root / "config")
            (root / "sozluk").mkdir()
            header = "kavram_id,tur,ad_tr,ad_en,e_kodu,wikidata,ust_kavramlar,kaynak\n"
            rows = ["en:glucose-syrup,gida_kavrami,glikoz şurubu,glucose syrup,,,,t",
                    "en:wheat,gida_kavrami,buğday,wheat,,,,t",
                    "en:wsg-1,gida_kavrami,,wheat glucose syrup,,,en:glucose-syrup,t",
                    "en:wsg-2,gida_kavrami,,Wheat  Glucose Syrup,,,en:glucose-syrup,t"]
            (root / "sozluk" / "kavram.csv").write_text(header + "\n".join(rows) + "\n", encoding="utf-8")
            (root / "sozluk" / "esanlamli.csv").write_text("kavram_id,metin,dil,iliski,kaynak\n", encoding="utf-8")
            dictionary = Dictionary(root)
            self.assertEqual(dictionary.specialise("en:glucose-syrup", ["en:wheat"]), "en:glucose-syrup")
            (root / "sozluk" / "kavram.csv").write_text(header + "\n".join(rows[:3]) + "\n", encoding="utf-8")
            self.assertEqual(Dictionary(root).specialise("en:glucose-syrup", ["en:wheat"]), "en:wsg-1")

    def test_unmatched_child_keeps_the_head(self):
        self.assertEqual(head_match("glikoz şurubu (zxqv)")["glikoz şurubu"].concept_id, "en:glucose-syrup")

    def test_a_declared_allergen_is_not_a_source_qualifier(self):
        """"(buğday içerir)" declares wheat, it does not say which syrup this is: no exemption by inference."""
        self.assertEqual(head_match("glikoz şurubu (buğday içerir)")["glikoz şurubu"].concept_id, "en:glucose-syrup")
        self.assertEqual(outcome("İçindekiler: glikoz şurubu (buğday içerir), şeker.", "colyak"), "Uygun değil")

    def test_a11_turkish_label_is_exempt_but_plain_wheat_is_not(self):
        self.assertEqual(outcome("İçindekiler: glikoz şurubu (buğday), şeker.", "colyak"), "Dikkat")
        self.assertEqual(outcome("İçindekiler: glikoz şurubu, buğday unu, şeker.", "colyak"), "Uygun değil")
        self.assertEqual(outcome("İçindekiler: glikoz şurubu (buğday, mısır), şeker.", "colyak"), "Uygun değil")


class MilkExpressionsTest(unittest.TestCase):
    EXPECTED = {
        "Yağlı inek sütü": "en:cow's-milk",
        "Pastörize inek sütü": "en:cow's-milk",
        "Pastörize inek *milk*": "en:cow's-milk",
        "Semi Skimmed UHT Milk": "en:semi-skimmed-milk",
        "kefir mayası": "en:kefir-ferment",
        "kefir kültürü": "en:kefir-ferment",
        "yoğurt kültürü": "en:yogurt-culture",
    }

    def test_each_expression_matches_its_concept(self):
        for text, concept in self.EXPECTED.items():
            with self.subTest(text=text):
                mentions, _, _ = split_label(text)
                self.assertEqual([x.concept_id for _, x in match_all(DICTIONARY, mentions)], [concept])

    def test_milk_now_reaches_the_lactose_rule(self):
        self.assertEqual(outcome("İçindekiler: Pastörize inek sütü, yoğurt kültürü.", "laktoz_intoleransi"), "Dikkat")


class HeaderAndInstructionsTest(unittest.TestCase):
    OFF49 = ("DOST TAM YAĞLI HOMOJENİZE YOĞURT İÇİNDEKİLER: Pastörize inek sütü, yoğurt kültürü. Son Tüketim Tarihi "
             "(STT) ve Parti No (P) ambalaj üzerinde olup, son tüketim tarihine kadar tüketilmelidir. Buzdolabında "
             "(+4°C'de) saklayınız. Homojenize edildiğinden yağı üzerinde birikmez.")

    def norms(self, text):
        mentions, may, _ = split_label(text)
        return [m.norm for m in flatten(mentions)], [m.norm for m in may]

    def test_off49_keeps_the_list_and_only_what_may_be_food(self):
        """Title and storage/date notes go; "yağı üzerinde birikmez" names fat, so it stays unknown (red line 3)."""
        self.assertEqual(self.kept(self.OFF49), (["pastörize inek sütü", "yoğurt kültürü",
                                                  "homojenize edildiğinden yağı üzerinde birikmez"], []))

    def test_header_inside_the_first_sentence_drops_the_product_name(self):
        self.assertEqual(self.norms("Kakaolu Bisküvi İçindekiler: un, şeker")[0], ["un", "şeker"])
        self.assertEqual(self.norms("Kakaolu Bisküvi ingredients : un, şeker")[0], ["un", "şeker"])

    def test_a_nested_header_is_not_a_title(self):
        self.assertEqual(self.norms("Süt, sos (içindekiler: su), tuz")[0][0], "süt")
        self.assertEqual(self.norms("Sos (içindekiler: su), tuz")[0][0], "sos")      # no comma before it either

    def test_a_header_after_a_top_level_comma_keeps_what_is_before_it(self):
        self.assertIn("süt", self.norms("Süt, İçindekiler: şeker")[0])

    def test_header_at_the_start_still_works(self):
        self.assertEqual(self.norms("İçindekiler: un, şeker")[0], ["un", "şeker"])

    def test_header_word_without_colon_is_not_a_header(self):
        self.assertEqual(self.norms("içindekiler listesi yok, un")[0], ["içindekiler listesi yok", "un"])

    def test_header_after_a_sentence_keeps_the_earlier_sentence(self):
        """Only a title in the same sentence is dropped: an earlier sentence may hold an ingredient (red line 3)."""
        self.assertIn("buğday unu", self.norms("Buğday unu. İçindekiler: şeker")[0])

    def kept(self, text):
        """What reaches the rule engine: mentions after matching (instruction-only mentions are dropped there)."""
        mentions, may, _ = split_label(text)
        return [m.norm for m, _ in match_all(DICTIONARY, mentions)], [m.norm for m, _ in match_all(DICTIONARY, may)]

    def test_instruction_sentence_is_not_an_ingredient_but_its_warning_counts(self):
        ingredients, may = self.kept("İçindekiler: süt, şeker. Serin yerde saklayınız, fındık içerebilir.")
        self.assertEqual(ingredients, ["süt", "şeker"])
        self.assertEqual(may, ["fındık"])

    def test_sentence_without_an_instruction_marker_stays(self):
        self.assertEqual(self.kept("İçindekiler: süt. Buğday unu, tuz.")[0], ["süt", "buğday unu", "tuz"])

    def test_the_ingredient_list_itself_is_never_lost(self):
        self.assertIn("buğday unu", self.kept("Buğday unu, tuz, serin yerde saklayınız")[0])

    def test_only_the_instruction_clause_is_dropped(self):
        """"Süt içerir; serin yerde saklayınız.": the declaration beside the instruction is still an ingredient."""
        self.assertEqual(self.kept("İçindekiler: şeker. Süt içerir; serin yerde saklayınız.")[0], ["şeker", "süt"])
        self.assertEqual(outcome("İçindekiler: şeker. Süt içerir; serin yerde saklayınız.", "laktoz_intoleransi"),
                         "Dikkat")

    def test_nothing_that_may_be_an_ingredient_is_dropped_with_an_instruction(self):
        """Red line 3: a mention is dropped only if it is unread, has no sub-ingredient, carries a marker, has no
        "içerir"/"içerebilir" and none of its words is in the dictionary. Otherwise it stays (unknown → risk up)."""
        cases = {
            "Su. Süt içerir ve serin yerde saklayınız.": "süt",
            "Su. Gluten içerir saklayınız.": "gluten",
            "Su. Süt tozu (açıldıktan sonra tüketiniz).": "süt tozu",
            "Su. Çekirdek, süt (saklayınız) içerir.": "süt",
            "Su. Buğday unu, süt (son tüketim tarihi: 2027).": "süt",
            "Su, şeker. Süt tozu, kakao son tüketim tarihi: 2026": "kakao",
            "Su. Isı edildiğinden süt, buğday içerir.": "süt",
            "Su. Fındık içerebilir, süt tozu parti no 5": "süt",
            "su, şeker, kaymak saklayınız": "kaymak",               # a food the dictionary does not know
            "su. Yumurtalı tüketiniz": "yumurtalı",
            "su, sütlü çikolata muhafaza ediniz, şeker": "sütlü",
            "İçindekiler: şeker, E250 tüketiniz": "e250",            # an additive joined to a note by OCR
            "Su. E 330 saklayınız": "330",
            "Su. B12 saklayınız": "b12",
            "şeker, kuru muhafaza ediniz": "kuru",                    # "kuru üzüm" split by a line break
        }
        for text, word in cases.items():
            with self.subTest(text=text):
                ingredients, may = self.kept(text)
                self.assertTrue(any(word in n for n in ingredients + may), (ingredients, may))

    def test_each_guard_keeps_a_doubtful_mention_on_its_own(self):
        """Words the dictionary does not know, so only the guard under test can keep the mention."""
        self.assertTrue(any("zxqv" in n for n in self.kept("Su. Zxqv içerir saklayınız.")[0]))        # a declaration
        self.assertIn("serin yerde saklayınız", self.kept("Su. Serin yerde saklayınız (zxqv).")[0])   # has a child
        from nutriscan.matching import Match
        from nutriscan.pipeline import _instruction_only
        from nutriscan.text import Mention
        note = Mention(raw="Serin yerde saklayınız", norm="serin yerde saklayınız")
        self.assertTrue(_instruction_only(note, Match()))
        self.assertFalse(_instruction_only(note, Match("en:milk", "exact", 1.0)))                   # already read

    def test_kuru_counts_only_inside_its_phrase(self):
        self.assertEqual(self.kept("Su. Serin ve kuru yerde muhafaza ediniz.")[0], ["su"])

    def test_a_title_with_a_declaration_or_warning_is_not_dropped(self):
        self.assertTrue(any("süt" in n for n in self.kept("Süt içerir İçindekiler: su, şeker")[0]))
        self.assertIn("fındık", self.kept("Eser miktarda fındık içerebilir içindekiler: su")[1])


if __name__ == "__main__":
    unittest.main()
