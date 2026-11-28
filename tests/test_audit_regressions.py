"""Regression tests for wrong outcomes found in the audit (docs/tasarim/00-denetim-raporu.md §A).

Each AuditRegressionTest case states the correct outcome. #8 wrote them as expected failures; #9 fixed the rule engine
and removed the markers. The one still marked needs a matching or exemption-list decision outside the engine.
One case per input, one assertion per case: expectedFailure stops at the first failing subTest, so a loop would hide
the rest. AuditInputsTest is never marked: a crash on these inputs must stay visible.
The cases test the engine's logic on the fixed test table (tests/fixtures/kurallar.csv), whose rows are all drafts,
hence include_drafts=True (D1).
Invariants: docs/tasarim/06-kural-motoru.md §2 (D2, D4, D7, D9).
"""
import unittest

from nutriscan.pipeline import analyze
from rule_fixture import fixture_rules
from nutriscan.types import Outcome

CONDITIONS = ["colyak", "diyabet", "kronik_bobrek", "hipertansiyon", "laktoz_intoleransi", "fenilketonuri", "sulfit_hassasiyeti"]
NO_NUTRITION = {"sekerler_g_100": None, "tuz_g_100": None}
LOW_NUTRITION = {"sekerler_g_100": 0.2, "tuz_g_100": 0.01}
NO_ISSUE = Outcome.NO_ISSUE_FOUND.value


def outcomes(text, nutrition=NO_NUTRITION, rules=None):
    """Run the whole pipeline with all seven conditions; condition id → outcome label."""
    rules = fixture_rules() if rules is None else rules
    result = analyze(text, nutrition, liquid=False, conditions=CONDITIONS, rules=rules, include_drafts=True)
    return {condition: r["sonuc"] for condition, r in result.results.items()}


def rules_without(condition, rule_type):
    """Fixture rule table minus one condition's rows of one type, so a test keeps exercising the engine's fallback."""
    return [r for r in fixture_rules() if not (r["durum"] == condition and r["kural_turu"] == rule_type)]


def pick(result, *conditions):
    return {c: result[c] for c in conditions}


def no_issue_found(result):
    return [c for c, o in result.items() if o == NO_ISSUE]


AUDIT_INPUTS = [
    ("", NO_NUTRITION),
    ("İçindekiler: 12, 6", NO_NUTRITION),
    ("Glutensiz.", NO_NUTRITION),
    ("", LOW_NUTRITION),
    ("İçindekiler: şeker. Eser miktarda süt içerebilir.", NO_NUTRITION),
    ("İçindekiler: tuz, su.", {"sekerler_g_100": None, "tuz_g_100": 0.301}),
    ("İçindekiler: wheat glucose syrup (buğday), şeker.", NO_NUTRITION),
    ("İçindekiler: glikoz şurubu (buğday), şeker.", NO_NUTRITION),
]


class AuditInputsTest(unittest.TestCase):
    def test_every_audit_input_gives_a_valid_outcome_for_every_condition(self):
        valid = {o.value for o in Outcome}
        for text, nutrition in AUDIT_INPUTS:
            with self.subTest(text=text, nutrition=nutrition):
                result = outcomes(text, nutrition)
                self.assertEqual(set(result), set(CONDITIONS))
                self.assertLessEqual(set(result.values()), valid)


class AuditRegressionTest(unittest.TestCase):
    # D2: with zero recognised ingredients no condition may be "Engel bulunmadı".
    def test_a1_empty_text_is_unverified(self):
        both = {"laktoz_intoleransi": "Doğrulanamadı", "sulfit_hassasiyeti": "Doğrulanamadı"}
        self.assertEqual(pick(outcomes(""), *both), both)

    def test_a1_numbers_only_is_unverified(self):
        both = {"laktoz_intoleransi": "Doğrulanamadı", "sulfit_hassasiyeti": "Doğrulanamadı"}
        self.assertEqual(pick(outcomes("İçindekiler: 12, 6"), *both), both)

    def test_d2_claim_alone_gives_no_condition_no_issue_found(self):
        self.assertEqual(no_issue_found(outcomes("Glutensiz.")), [])

    def test_d2_nutrition_alone_gives_no_condition_no_issue_found(self):
        self.assertEqual(no_issue_found(outcomes("", LOW_NUTRITION)), [])

    # D4: a "may contain" mention matching a presence target blocks "Engel bulunmadı" even without a may-contain row.
    # The rule table is pinned without a lactose may-contain row, so adding that row (#14) cannot hide a missing fallback.
    def test_a2_may_contain_milk_is_caution_without_a_may_contain_rule(self):
        rules = rules_without("laktoz_intoleransi", "icerebilir")
        result = outcomes("İçindekiler: şeker. Eser miktarda süt içerebilir.", rules=rules)
        self.assertEqual(result["laktoz_intoleransi"], "Dikkat")

    # D7: salt 0.301 g → sodium 0.1204 g > 0.12 g; the comparison uses the raw value, not a rounded one.
    def test_a7_sodium_just_above_low_limit_is_caution(self):
        result = outcomes("İçindekiler: tuz, su.", {"sekerler_g_100": None, "tuz_g_100": 0.301})
        self.assertEqual(result["hipertansiyon"], "Dikkat")

    # D9: "buğday" inside an exempt wheat glucose syrup does not fire CEL-01; no gluten-free claim → CEL-04 (Dikkat).
    # The parent here resolves to the exempt concept itself, so this case tests only the engine.
    def test_a11_exemption_is_inherited_by_sub_ingredients(self):
        self.assertEqual(outcomes("İçindekiler: wheat glucose syrup (buğday), şeker.")["colyak"], "Dikkat")

    # Same audit label in Turkish: "glikoz şurubu" resolves to the generic en:glucose-syrup, not the exempt concept, so
    # this also needs a matching or exemption-list decision (owners: matching Ozan, rule table Hilal).
    @unittest.expectedFailure
    def test_a11_turkish_label_wheat_glucose_syrup_is_exempt(self):
        self.assertEqual(outcomes("İçindekiler: glikoz şurubu (buğday), şeker.")["colyak"], "Dikkat")


if __name__ == "__main__":
    unittest.main()
