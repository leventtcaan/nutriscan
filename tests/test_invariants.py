"""Rule engine invariants D1, D2, D4, D5, D7, D9 and the uncertainty property (docs/tasarim/06-kural-motoru.md §2).

The audit cases for the same invariants live in test_audit_regressions.py; these tests pin the general rule.
"""
import csv
import functools
import json
import pathlib
import random
import string
import tempfile
import unittest

from nutriscan.matching import Dictionary
from nutriscan.pipeline import analyze
from nutriscan.rules import active_rules, load_rules
from rule_fixture import fixture_rules
from nutriscan.types import Outcome

CONDITIONS = ["colyak", "diyabet", "kronik_bobrek", "hipertansiyon", "laktoz_intoleransi", "fenilketonuri", "sulfit_hassasiyeti"]
NO_NUTRITION = {"sekerler_g_100": None, "tuz_g_100": None}
GOLDEN = pathlib.Path(__file__).resolve().parent / "golden" / "prototype_v0.json"
SEVERITY = {o.value: o.severity for o in Outcome}
UNCERTAINTY_SOURCE = "AGENTS.md kırmızı çizgi 3"

DICTIONARY = Dictionary()
# Matching is deterministic; caching it keeps the 200-label property test fast. Test-only, not product code.
DICTIONARY.match = functools.lru_cache(maxsize=None)(DICTIONARY.match)
DRAFT_RULES = fixture_rules()   # fixed test table (tests/fixtures/kurallar.csv)


def run(text, nutrition=NO_NUTRITION, rules=DRAFT_RULES):
    """The engine's logic on today's all-draft table (drafts opted in explicitly)."""
    return analyze(text, nutrition, liquid=False, conditions=CONDITIONS, dictionary=DICTIONARY, rules=rules,
                   include_drafts=True).results


def outcome(text, condition, nutrition=NO_NUTRITION):
    return run(text, nutrition)[condition]["sonuc"]


def reviewed(row, first="Ayşe", second="Mehmet"):
    return {**row, "durum_satir": "etkin", "kontrol_eden_1": first, "kontrol_eden_2": second, "kontrol_tarihi": "2026-11-28"}


class ActiveRulesOnlyTest(unittest.TestCase):
    """D1 / K6: only rows reviewed by two different people (neither the author) count, unless drafts are opted in."""

    def write_table(self, rows):
        header = list(DRAFT_RULES[0].keys()) + (["yazan"] if "yazan" not in DRAFT_RULES[0] else [])
        f = tempfile.NamedTemporaryFile("w", suffix=".csv", delete=False, encoding="utf-8", newline="")
        writer = csv.DictWriter(f, fieldnames=header)
        writer.writeheader()
        for row in rows:
            writer.writerow({k: row.get(k, "") for k in header})
        f.close()
        self.addCleanup(pathlib.Path(f.name).unlink)
        return f.name

    def ids(self, rows, include_drafts=False):
        return [r["kural_id"] for r in load_rules(self.write_table(rows), include_drafts=include_drafts)]

    def test_default_loads_only_rows_with_two_reviewers(self):
        rows = [
            {"kural_id": "X-01", "durum": "x", "durum_satir": "etkin", "kontrol_eden_1": "Ayşe", "kontrol_eden_2": "Mehmet"},
            {"kural_id": "X-02", "durum": "x", "durum_satir": "etkin", "kontrol_eden_1": "Ayşe", "kontrol_eden_2": ""},
            {"kural_id": "X-03", "durum": "x", "durum_satir": "etkin", "kontrol_eden_1": " ", "kontrol_eden_2": " "},
        ]
        self.assertEqual(self.ids(rows), ["X-01"])
        self.assertEqual(self.ids(rows, include_drafts=True), ["X-01", "X-02", "X-03"])

    def test_one_reviewer_is_not_enough_when_the_author_is_named(self):
        # With `yazan` empty, the author check alone would hide a "one reviewer is enough" bug; name the author here.
        rows = [{"kural_id": "X-01", "durum": "x", "durum_satir": "etkin", "yazan": "Zeynep",
                 "kontrol_eden_1": "Ayşe", "kontrol_eden_2": ""}]
        self.assertEqual(self.ids(rows), [])

    def test_same_person_twice_is_one_review(self):
        rows = [{"kural_id": "X-01", "durum": "x", "durum_satir": "etkin", "kontrol_eden_1": "Ayşe", "kontrol_eden_2": " ayşe "}]
        self.assertEqual(self.ids(rows), [])

    def test_author_cannot_review_own_row(self):
        rows = [{"kural_id": "X-01", "durum": "x", "durum_satir": "etkin", "yazan": "Ayşe",
                 "kontrol_eden_1": "Ayşe", "kontrol_eden_2": "Mehmet"}]
        self.assertEqual(self.ids(rows), [])

    def test_status_column_must_say_active_where_present(self):
        row = {"kural_id": "X-01", "durum": "x", "kontrol_eden_1": "Ayşe", "kontrol_eden_2": "Mehmet"}
        self.assertEqual([r["kural_id"] for r in active_rules([{**row, "durum_satir": "taslak"}])], [])
        self.assertEqual([r["kural_id"] for r in active_rules([{**row, "durum_satir": "etkin"}])], ["X-01"])

    def test_row_whose_prerequisite_is_a_draft_is_not_loaded(self):
        # LAK-02 ("no milk declared" → Engel bulunmadı) only means something after LAK-01 (milk check) has run.
        lak01, lak02 = (r for r in DRAFT_RULES if r["kural_id"] in ("LAK-01", "LAK-02"))
        self.assertEqual(self.ids([lak01, reviewed(lak02)]), [])
        self.assertEqual(self.ids([reviewed(lak01), reviewed(lak02)]), ["LAK-01", "LAK-02"])

    def test_draft_prerequisite_never_yields_false_reassurance(self):
        lak01, lak02 = (r for r in DRAFT_RULES if r["kural_id"] in ("LAK-01", "LAK-02"))
        rules = load_rules(self.write_table([lak01, reviewed(lak02)]))
        result = analyze("İçindekiler: süt, şeker.", NO_NUTRITION, liquid=False, conditions=["laktoz_intoleransi"],
                         dictionary=DICTIONARY, rules=rules).results
        self.assertEqual(result["laktoz_intoleransi"]["sonuc"], "Doğrulanamadı")

    def test_analyze_filters_drafts_by_default_even_when_rules_are_supplied(self):
        results = analyze("İçindekiler: buğday unu, şeker.", NO_NUTRITION, liquid=False, conditions=CONDITIONS,
                          dictionary=DICTIONARY, rules=DRAFT_RULES).results
        self.assertEqual({c: r["sonuc"] for c, r in results.items()}, {c: "Doğrulanamadı" for c in CONDITIONS})

    def test_analyze_can_include_drafts(self):
        results = analyze("İçindekiler: buğday unu, şeker.", NO_NUTRITION, liquid=False, conditions=["colyak"],
                          dictionary=DICTIONARY, include_drafts=True).results
        self.assertEqual(results["colyak"]["sonuc"], "Uygun değil")


class NoActiveRuleTest(unittest.TestCase):
    """D5: a condition without active rows is "Doğrulanamadı" and says why."""

    def test_condition_without_rules_is_unverified_with_a_scope_note(self):
        result = run("İçindekiler: şeker.", rules=[])["colyak"]
        self.assertEqual(result["sonuc"], "Doğrulanamadı")
        self.assertEqual(len(result["kurallar"]), 1)
        self.assertIn("etkin kural yok", result["kurallar"][0]["neden"])


class NothingFiredTest(unittest.TestCase):
    """Red line 3: a condition has rows but none of them fired (no default either) → "Doğrulanamadı", never a guess."""

    def test_no_fired_row_is_unverified(self):
        cel01 = [r for r in DRAFT_RULES if r["kural_id"] == "CEL-01"]
        result = run("İçindekiler: mısır unu, tuz.", rules=cel01)["colyak"]
        self.assertEqual((result["sonuc"], result["kurallar"]), ("Doğrulanamadı", []))


class NothingRecognisedTest(unittest.TestCase):
    """D2: with zero recognised ingredients no condition may be "Engel bulunmadı"."""

    def test_noise_and_unknown_only(self):
        results = run("İçindekiler: qxzvjw, 12.", {"sekerler_g_100": 0.1, "tuz_g_100": 0.01})
        self.assertEqual([c for c, r in results.items() if r["sonuc"] == "Engel bulunmadı"], [])

    def test_raise_is_explained_as_uncertainty(self):
        result = run("")["laktoz_intoleransi"]
        self.assertEqual(result["sonuc"], "Doğrulanamadı")
        self.assertIn(UNCERTAINTY_SOURCE, [r["kaynak"] for r in result["kurallar"]])

    def test_one_recognised_ingredient_lifts_the_guard(self):
        self.assertEqual(outcome("İçindekiler: şeker.", "laktoz_intoleransi"), "Engel bulunmadı")


class MayContainFallbackTest(unittest.TestCase):
    """D4: a may-contain mention on a presence target blocks "Engel bulunmadı" when the condition has no may-contain row."""

    def test_sulphite_may_contain_is_caution(self):
        self.assertEqual(outcome("İçindekiler: şeker. E220 içerebilir.", "sulfit_hassasiyeti"), "Dikkat")

    def test_untargeted_may_contain_changes_nothing(self):
        self.assertEqual(outcome("İçindekiler: şeker. Fındık içerebilir.", "laktoz_intoleransi"), "Engel bulunmadı")

    def test_existing_may_contain_row_still_decides(self):
        result = run("İçindekiler: şeker. Buğday içerebilir.")["colyak"]
        self.assertEqual(result["sonuc"], "Dikkat")
        self.assertIn("CEL-02", [r["kural_id"] for r in result["kurallar"]])


class RawAmountTest(unittest.TestCase):
    """D7: amounts are compared without rounding."""

    def test_sodium_just_above_limit(self):
        self.assertEqual(outcome("İçindekiler: tuz.", "kronik_bobrek", {"sekerler_g_100": None, "tuz_g_100": 0.301}),
                         "Dikkat")

    def test_reason_shows_the_value_that_crossed_the_limit(self):
        result = run("İçindekiler: tuz.", {"sekerler_g_100": None, "tuz_g_100": 0.300001})["hipertansiyon"]
        self.assertEqual(result["sonuc"], "Dikkat")
        self.assertIn("sodyum 0,1200004 g", result["kurallar"][0]["neden"])

    def test_sodium_below_limit(self):
        self.assertEqual(outcome("İçindekiler: tuz.", "kronik_bobrek", {"sekerler_g_100": None, "tuz_g_100": 0.29}),
                         "Engel bulunmadı")


class InheritedExemptionTest(unittest.TestCase):
    """D9: an exemption covers the exempt ingredient's sub-ingredients, and only those."""

    def test_sub_ingredient_of_exempt_parent_does_not_fire(self):
        result = run("İçindekiler: wheat glucose syrup (buğday), şeker.")["colyak"]
        self.assertNotIn("CEL-01", [r["kural_id"] for r in result["kurallar"]])

    def test_same_ingredient_outside_the_exempt_parent_still_fires(self):
        self.assertEqual(outcome("İçindekiler: wheat glucose syrup (buğday), buğday unu.", "colyak"), "Uygun değil")


class UncertaintyOnlyRaisesRiskTest(unittest.TestCase):
    """Property (06 §2): adding an unrecognised ingredient to a label never lowers any condition's severity."""

    def test_adding_unknown_never_lowers_severity(self):
        rng = random.Random(7)
        golden = json.loads(GOLDEN.read_text(encoding="utf-8"))
        before_cache = {}
        for i in range(200):
            label = rng.choice(golden)["label"]
            text = label["icindekiler"]
            nutrition = {k: (float(label[k].replace(",", ".")) if label[k].strip() else None)
                         for k in ("sekerler_g_100", "tuz_g_100")}
            token = unknown_token(rng)
            mutated = insert_ingredient(text, token, rng)
            key = (text, tuple(nutrition.items()))
            if key not in before_cache:
                before_cache[key] = run(text, nutrition)
            before, after = before_cache[key], run(mutated, nutrition)
            for condition in CONDITIONS:
                with self.subTest(i=i, condition=condition, text=mutated):
                    self.assertGreaterEqual(SEVERITY[after[condition]["sonuc"]], SEVERITY[before[condition]["sonuc"]])


def unknown_token(rng):
    while True:
        token = "".join(rng.choice("qxzjvw") for _ in range(7))
        if DICTIONARY.match(token).method == "unknown":
            return token


def insert_ingredient(text, token, rng):
    """Add `token` as one more ingredient: after the header, or at a random top-level comma."""
    head, sep, rest = text.partition(":")
    if not sep:
        head, rest = "", text
    commas = [i for i, ch in enumerate(rest) if ch == ","]
    if commas and rng.random() < 0.5:
        at = rng.choice(commas) + 1
        rest = f"{rest[:at]} {token},{rest[at:]}"
    else:
        rest = f" {token},{rest}"
    return f"{head}{sep}{rest}" if sep else rest.lstrip()


class UnreadHeadTest(unittest.TestCase):
    """D3: "ekmek harcı (E300)" is taken for the job of the additive, but nobody has read the words "ekmek harcı"."""

    def test_an_unread_head_of_e_numbers_keeps_the_label_uncertain(self):
        self.assertEqual(outcome("Şeker, su. Glutensiz.", "colyak"), "Engel bulunmadı")
        for head in ("ekmek harcı", "zxqv"):
            with self.subTest(head):
                result = run(f"Şeker, {head} (E300). Glutensiz.")["colyak"]
                self.assertEqual(result["sonuc"], "Doğrulanamadı")
                self.assertIn(head, result["kurallar"][-1]["neden"])

    def test_a_source_named_in_the_head_is_not_lost(self):
        for head in ("arpa şehriye", "modifiye buğday nişastalı karışım"):
            with self.subTest(head):
                self.assertEqual(outcome(f"Şeker, {head} (E300). Glutensiz.", "colyak"), outcome(f"Şeker, {head}. Glutensiz.", "colyak"))
        self.assertEqual(outcome("Şeker, arpa şehriye (E300).", "colyak"), "Uygun değil")

    def test_a_job_the_dictionary_knows_is_read(self):
        self.assertEqual(outcome("Şeker, renklendirici (E102). Glutensiz.", "colyak"), "Engel bulunmadı")


if __name__ == "__main__":
    unittest.main()
