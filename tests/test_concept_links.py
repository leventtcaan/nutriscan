"""data/sozluk/ekip_ust_kavram.csv: parents the OFF import lacks, so a rule that targets rye also reaches rye flour.

"Çavdar unu, tuz. Glutensiz." once read as "Engel bulunmadı": OFF puts en:rye-flour under en:cereal-flour only."""
import collections
import csv
import pathlib
import re
import unittest

from nutriscan import config
from nutriscan.matching import Dictionary
from nutriscan.pipeline import analyze
from nutriscan.rules import load_rules

DICTIONARY = Dictionary()
RULES = load_rules(include_drafts=True)
BY_ID = {row["kural_id"]: row for row in RULES}


def outcome(text, condition):
    return analyze(text, {}, False, [condition], dictionary=DICTIONARY, rules=RULES, include_drafts=True).results[condition]["sonuc"]


def rows(path):
    with path.open(encoding="utf-8", newline="") as file:
        return list(csv.DictReader(file))


class ExamplesTest(unittest.TestCase):
    GLUTEN = ("Çavdar unu", "Malt", "Malt ekstraktı", "Arpa maltı", "Arpa maltı ekstraktı", "Buğday proteini", "Buğday nişastası",
              "Buğday lifi", "Yulaf lifi", "Yulaf içeceği", "Çavdar ekmeği", "Kavuzlu buğday unu", "spelt flour", "emmer flour",
              "barley malt syrup", "wheat noodles", "wheat breadcrumbs", "wheat tortilla", "cereals containing gluten",
              "durum wheat semolina pasta", "oat base", "rye fiber")
    LACTOSE = ("Sütlü çikolata", "Süt ürünü", "Süt proteini", "Peynir altı suyu proteini", "Sodyum kazeinat", "Süt yağı",
               "Yayık altı suyu tozu", "milk filling", "cream sauce", "cheese sauce", "buttermilk", "whole milk chocolate")

    def test_a_gluten_free_claim_never_clears_a_cereal(self):
        for name in self.GLUTEN:
            with self.subTest(name):
                self.assertEqual(outcome(f"{name}, tuz. Glutensiz.", "colyak"), "Uygun değil")

    def test_dairy_reaches_the_lactose_rule(self):
        for name in self.LACTOSE:
            with self.subTest(name):
                self.assertEqual(outcome(f"{name}, tuz.", "laktoz_intoleransi"), "Dikkat")

    def test_exempt_and_lookalike_names_stay_clear(self):
        for name in ("Buğday bazlı glikoz şurubu", "Glikoz şurubu (buğday)", "Buğday bazlı dekstroz", "Buğday bazlı maltodekstrin",
                     "Karabuğday unu", "Mısır maltı", "Mısır irmiği", "Arpacık soğanı"):
            with self.subTest(name):
                self.assertEqual(outcome(f"{name}, tuz. Glutensiz.", "colyak"), "Engel bulunmadı")
        for name in ("Kakao yağı", "Soya sütü", "Yoğurt kültürü", "Yulaf sütü", "Arı sütü", "peanut butter"):
            with self.subTest(name):
                self.assertEqual(outcome(f"{name}, tuz.", "laktoz_intoleransi"), "Doğrulanamadı")

    def test_an_exemption_covers_only_the_named_source(self):
        for text in ("Buğday bazlı glikoz şurubu (arpa), tuz. Glutensiz.", "Buğday bazlı glikoz şurubu (buğday içerir), tuz. Glutensiz.",
                     "Glikoz şurubu (buğday (çavdar)), tuz. Glutensiz."):
            with self.subTest(text):
                self.assertEqual(outcome(text, "colyak"), "Uygun değil")
        self.assertEqual(outcome("Buğday bazlı glikoz şurubu (buğday), tuz. Glutensiz.", "colyak"), "Engel bulunmadı")

    def test_a_link_for_the_concept_alone_is_not_inherited(self):
        self.assertIn("en:barley", DICTIONARY.ancestors("en:malt"))
        self.assertNotIn("en:barley", DICTIONARY.ancestors("en:corn-malt"))


class EveryNameIsLinkedTest(unittest.TestCase):
    """Every concept whose name or spelling holds a word of an allergen group reaches a rule target, or a YOK row says why not.
    A new concept or spelling breaks this test until someone decides."""

    DAIRY = (r"\bmilk|dairy|lactose|laktoz|whey|casein|kazein|\bbutter(?!nut|fish)|butterfat|\bghee\b|cheese|cheddar"
             r"|yogh?urt|kefir|\bcream(?:ed)?\b|custard|colostrum|\bsüt|peynir|yoğurt|tereya|\bkrema|kaymak|\bayran|mandıra")
    WORDS = {
        "en:gluten": (("CEL-01", "CEL-05", "CEL-06"), r"(?<!buck)wheat|\brye\b|barley|\boats?\b|spelt|khorasan|kamut|triticale|\bmalt(?:ed)?\b"
                      r"|gluten|durum|semolina|emmer|einkorn|farro|seitan|bulgur|couscous|\bpanko\b|\budon\b|\bbeer\b"
                      r"|(?<!kara)buğday|siyez|çavdar|\barpa(?!cık)|yulaf|irmik|irmiği|\bmalt[ıi]?\b|\bbira\b"),
        "en:milk": (("LAK-01",), DAIRY),
        "en:dairy": (("SUT-01",), DAIRY),
        "en:egg": (("YUM-01",), r"\begg(?!plant)|yumurta|\bmayonn|\bmayonez|meringue|lysozyme|lizozim"),
        "en:peanut": (("YFI-01",), r"peanut|yer ?fıstığı"),
        "en:soya-bean": (("SOY-01", "SOY-04"), r"\bsoy(?!lent)|\bsoja|tofu|tempeh|edamame|\bmiso\b|\bokara\b|\btamari\b"),
        "en:fish": (("BAL-01",), r"(?<!shell)(?<!cray)(?<!cuttle)(?<!jelly)(?<!star)fish(?!-)|\bbalık|(?<!mürekkep )balığı|anchov|ançüez|hamsi"
                    r"|salmon|somon|\btuna\b|\bcod\b|sardin|mackerel|uskumru|herring|haddock|trout|alabalık|surimi|caviar|havyar|pollock"),
        "en:crustacean": (("KAB-01",), r"crustace|shrimp|karides|prawn|\bcrabs?\b|yengeç|lobster|ıstakoz|crayfish|kerevit|\bkrill|langoustine|shellfish"),
        "en:mollusc": (("YMS-01",), r"mollus|squid|kalamar|octopus|ahtapot|mussel|midye|oyster|istiridye|\bclam|scallop|\bsnail|cuttlefish"
                       r"|mürekkep balığı|abalone|shellfish"),
        "en:tree-nut": (("SKM-01",), r"\bnuts?\b|almond|\bbadem|hazelnut|\bfındık|walnut|(?<!hindistan )\bceviz|cashew|\bkaju|pecan|pikan"
                        r"|brazil nut|pistachi|antep fıst|macadamia|pralin|marzipan|nougat|sert kabuklu"),
        "en:sesame": (("SUS-01",), r"sesame|susam|tahin\b|tahini"),
        "en:mustard": (("HAR-01",), r"mustard|hardal"),
        "en:celery": (("KER-01",), r"\bceler(?:y|iac)|kereviz"),
        "en:lupin-bean": (("ACB-01",), r"lupin|acı bakla|lüpen"),
    }

    def test_scan(self):
        names = collections.defaultdict(list)
        for path in (config.aliases_path(), config.team_aliases_path()):
            for row in rows(path):
                names[row["kavram_id"]].append(row["metin"])
        excused = collections.defaultdict(set)
        for row in rows(config.team_parents_path()):
            if row["iliski"] == "YOK":
                excused[row["ust_id"]].add(row["kavram_id"])
        # The dairy decisions serve both milk rules; only "without lactose" differs, and that is still milk (allergy).
        excused["en:dairy"] = excused["en:milk"] - {"en:milk-fat-without-lactose", "ekip:laktozsuz-sut"}
        for group, (rule_ids, words) in self.WORDS.items():
            targets = {target for rule_id in rule_ids for target in BY_ID[rule_id]["hedef"].split("|")}
            found = {concept_id for concept_id, concept in DICTIONARY.concepts.items()
                     if any(re.search(words, name.casefold()) for name in
                            (concept_id[3:].replace("-", " "), concept["ad_tr"], concept["ad_en"], *names[concept_id]))}
            linked = {concept_id for concept_id in found if targets & {concept_id, *DICTIONARY.ancestors(concept_id)}}
            with self.subTest(group):
                self.assertEqual(sorted(found - linked - excused[group]), [])
                self.assertEqual(sorted(excused[group] & linked), [], "excused, yet linked: remove the YOK row")
                self.assertGreater(len(linked), 5)


if __name__ == "__main__":
    unittest.main()
