"""Draft allergen rows (Ö-18): the TGK Annex 1 groups the first conditions did not cover. Contains → Uygun değil,
may contain → Dikkat, not on the label → Doğrulanamadı, never a positive result."""
import unittest

from nutriscan.matching import Dictionary
from nutriscan.pipeline import analyze
from nutriscan.rules import load_rules

DICTIONARY = Dictionary()
RULES = load_rules(include_drafts=True)
GROUPS = {   # condition: (rule prefix, Annex 1 line, label names)
    "yumurta_alerjisi": ("YUM", 3, ("Yumurta akı tozu", "Mayonez", "egg white powder")),
    "yer_fistigi_alerjisi": ("YFI", 5, ("Yer fıstığı ezmesi", "Yer fıstığı yağı", "peanuts")),
    "soya_alerjisi": ("SOY", 6, ("Soya lesitini", "Soya proteini", "Soya sosu", "tofu", "Soya içeceği")),
    "sut_alerjisi": ("SUT", 7, ("Laktozsuz süt", "Yağsız süt tozu", "Süt yağı", "Kaşar peyniri", "Sütlü çikolata", "Laktoz", "Kazeinat",
                                 "Laktozsuz inek sütü", "Laktozsuz peynir", "Yarım yağlı süt")),
    "sert_kabuklu_alerjisi": ("SKM", 8, ("Fındık püresi", "Antep fıstığı", "Ceviz içi", "Kaju fıstığı", "Badem ezmesi", "Kuruyemiş",
                                             "Badem sütü", "Fındık içeceği", "Badem yağı", "Kaju ezmesi")),
    "balik_alerjisi": ("BAL", 4, ("Ton balığı", "Balık jelatini", "Hamsi", "Ançüez")),
    "kabuklu_alerjisi": ("KAB", 2, ("Karides", "Yengeç", "krill", "Karides eti")),
    "yumusakca_alerjisi": ("YMS", 14, ("Midye", "Kalamar", "Ahtapot")),
    "susam_alerjisi": ("SUS", 11, ("Tahin", "Susam yağı", "Susam tohumu", "Susam ezmesi")),
    "hardal_alerjisi": ("HAR", 10, ("Hardal", "Hardal tozu", "mustard seed")),
    "kereviz_alerjisi": ("KER", 9, ("Kereviz tozu", "celeriac", "celery salt")),
    "aci_bakla_alerjisi": ("ACB", 13, ("Acı bakla unu", "lupin flour", "Lupin unu", "Lüpen unu", "Lupin proteini")),
}


def outcomes(text, conditions=tuple(GROUPS)):
    results = analyze(text, {}, False, list(conditions), dictionary=DICTIONARY, rules=RULES, include_drafts=True).results
    return {condition: result["sonuc"] for condition, result in results.items()}


class AllergenRulesTest(unittest.TestCase):
    def test_contains_and_may_contain(self):
        for condition, (_, _, names) in GROUPS.items():
            for name in names:
                with self.subTest(condition=condition, name=name):
                    self.assertEqual(outcomes(f"Su, {name}, tuz.", [condition])[condition], "Uygun değil")
                    self.assertEqual(outcomes(f"Su, tuz. Eser miktarda {name} içerebilir.", [condition])[condition], "Dikkat")

    def test_an_unrelated_label_is_never_positive(self):
        self.assertEqual(set(outcomes("Su, tuz, şeker.").values()), {"Doğrulanamadı"})

    def test_lookalikes_do_not_trigger(self):
        for name, condition in (("Hindistan cevizi yağı", "sert_kabuklu_alerjisi"), ("Muskat cevizi", "sert_kabuklu_alerjisi"),
                                ("Yer fıstığı", "sert_kabuklu_alerjisi"), ("Antep fıstığı", "yer_fistigi_alerjisi"),
                                ("Tam rafine soya yağı", "soya_alerjisi"), ("Kakao yağı", "sut_alerjisi"),
                                ("Soya sütü", "sut_alerjisi"), ("Badem sütü", "sut_alerjisi"), ("Kalamar", "kabuklu_alerjisi"), ("Karides", "yumusakca_alerjisi"),
                                ("Karides", "balik_alerjisi")):
            with self.subTest(name=name, condition=condition):
                self.assertEqual(outcomes(f"{name}, tuz.", [condition])[condition], "Doğrulanamadı")

    def test_soy_oil_is_exempt_only_when_fully_refined(self):
        for text, expected in (("Rafine soya yağı.", "Dikkat"), ("Tam rafine soya yağı (soya).", "Doğrulanamadı"),
                               ("Tam rafine soya yağı (soya), soya unu.", "Uygun değil")):
            with self.subTest(text):
                self.assertEqual(outcomes(text, ["soya_alerjisi"])["soya_alerjisi"], expected)

    def test_fistik_ezmesi_does_not_say_which_nut(self):
        self.assertEqual(outcomes("Fıstık ezmesi (Antep fıstığı).", ["yer_fistigi_alerjisi"])["yer_fistigi_alerjisi"], "Doğrulanamadı")
        self.assertEqual(outcomes("Yer fıstığı ezmesi.", ["yer_fistigi_alerjisi"])["yer_fistigi_alerjisi"], "Uygun değil")

    def test_lactose_free_milk_is_not_a_lactose_source(self):
        for name in ("Laktozsuz süt", "Laktozsuz inek sütü", "Laktozsuz peynir"):
            self.assertEqual(outcomes(name, ["laktoz_intoleransi"])["laktoz_intoleransi"], "Doğrulanamadı", name)

    def test_lactose_free_milk_is_still_milk(self):
        self.assertEqual(outcomes("Laktozsuz süt.", ["sut_alerjisi"])["sut_alerjisi"], "Uygun değil")

    def test_rows_are_unreviewed_drafts_with_the_annex_line(self):
        for condition, (prefix, line, _) in GROUPS.items():
            rows = {row["kural_id"]: row for row in RULES if row["durum"] == condition}
            with self.subTest(condition):
                self.assertEqual(sorted(rows), [f"{prefix}-0{n}" for n in (1, 2, 3, 4)[:4 if prefix == "SOY" else 3]])
                self.assertEqual((rows[f"{prefix}-01"]["kaynak_id"], rows[f"{prefix}-01"]["kaynak_bolum"]),
                                 ("tgk-etiketleme-2017", f"Ek-1, {line}. satır"))
                for row in rows.values():
                    self.assertEqual((row["durum_satir"], row["yazan"], row["kontrol_eden_1"], row["kontrol_eden_2"]),
                                     ("taslak", "leventtcaan", "", ""))


if __name__ == "__main__":
    unittest.main()
