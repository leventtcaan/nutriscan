"""Template explanations and the deterministic guard (#32, docs/tasarim/08-aciklama-katmani.md §3–§5).

The badge in the app is drawn from `outcome`, never from this text; the text only says the same thing in plain Turkish,
and the guard proves it does not say anything else.
"""
import json
import pathlib
import re
import unittest

from api_fixtures import CONDITIONS_ROWS, DICTIONARY, client, reviewed_rows
from nutriscan.explain import TemplateExplainer, guard, load_settings, vocabulary

NAMES = {row["durum_id"]: row["ad_tr"] for row in CONDITIONS_ROWS}
ALL = list(NAMES)
TEMPLATES = pathlib.Path(__file__).resolve().parents[1] / "service" / "nutriscan" / "explain" / "templates"
GOLDEN = pathlib.Path(__file__).resolve().parent / "golden" / "prototype_v0.json"
SETTINGS = load_settings()
VOCAB = vocabulary(DICTIONARY)


def response(c, text, conditions=ALL, nutrition=None, **extra):
    body = {"ingredients_text": text, "conditions": conditions, **extra}
    if nutrition:
        body["nutrition"] = nutrition
    r = c.post("/v1/analyses", json=body)
    assert r.status_code == 200, r.text
    return r.json()


class ExplainerTest(unittest.TestCase):
    def setUp(self):
        self.c, path = client(reviewed_rows())
        self.addCleanup(path.unlink)
        self.explainer = TemplateExplainer(NAMES)

    def explain(self, text, conditions=ALL, nutrition=None):
        body = response(self.c, text, conditions, nutrition)
        return body, self.explainer.explain(body["results"])

    def test_each_condition_is_stated_with_its_exact_label(self):
        body, e = self.explain("İçindekiler: buğday unu, şeker. Eser miktarda süt içerebilir.",
                               ["colyak", "diyabet", "laktoz_intoleransi"], {"basis": "per_100g", "sugars_g": 48})
        self.assertEqual((e.generator, e.guard_passed), ("template", True))
        for r in body["results"]:
            self.assertIn(f"{NAMES[r['condition_id']]} için {r['outcome_label_tr']}", e.text_tr)

    def test_decisive_reason_is_the_one_with_the_result_outcome(self):
        # Lactose: the D4 raise (Dikkat) decides, not the LAK-02 default (Engel bulunmadı) that also fired.
        _, e = self.explain("İçindekiler: şeker. Eser miktarda süt içerebilir.", ["laktoz_intoleransi"])
        self.assertIn('"içerebilir" uyarısı var (süt)', e.text_tr)
        self.assertNotIn("beyanı yok", e.text_tr)

    def test_missing_nutrition_names_the_field_in_turkish(self):
        _, e = self.explain("İçindekiler: şeker.", ["diyabet", "hipertansiyon"])
        self.assertIn("şekerler", e.text_tr)
        self.assertIn("sodyum", e.text_tr)

    def test_amount_reason_uses_the_turkish_nutrient_name(self):
        _, e = self.explain("İçindekiler: şeker.", ["diyabet"], {"basis": "per_100g", "sugars_g": 48})
        self.assertIn("şekerler 48 g", e.text_tr)
        self.assertNotIn("sekerler", e.text_tr)

    def test_label_text_is_never_echoed_into_an_uncertain_result(self):
        # OCR text that reads like an outcome must not reach the explanation (it would contradict the badge).
        body = response(self.c, "İçindekiler: Engel bulunmadı, şeker.", ["laktoz_intoleransi"])
        self.assertEqual(body["results"][0]["outcome"], "UNVERIFIED")
        self.assertNotIn("Engel bulunmadı", body["explanation"]["text_tr"])
        self.assertTrue(body["explanation"]["guard_passed"])

    def test_amount_names_the_labelling_threshold(self):
        _, e = self.explain("İçindekiler: şeker.", ["diyabet"], {"basis": "per_100g", "sugars_g": 48})
        self.assertIn("yasal eşik", e.text_tr)
        self.assertIn("klinik bir sınır değildir", e.text_tr)

    def test_missing_sodium_can_be_given_as_salt(self):
        # Through the API, i.e. with the ingredient-scope check on: "tuz" is a dictionary term but here our own wording.
        body = response(self.c, "İçindekiler: şeker.", ["hipertansiyon"])
        self.assertIn("sodyum ya da tuz", body["explanation"]["text_tr"])
        self.assertTrue(body["explanation"]["guard_passed"])

    def test_long_result_falls_back_to_the_short_form(self):
        _, e = self.explain("İçindekiler: buğday unu, şeker, tuz, E338, E951, E220, süt. Glutensiz.", ALL,
                            {"basis": "per_100g", "sugars_g": 48, "salt_g": 2})
        self.assertLessEqual(len(e.text_tr), SETTINGS.max_length)
        self.assertTrue(e.guard_passed)

    def test_every_golden_label_gets_a_text_that_passes_the_guard(self):
        golden = json.loads(GOLDEN.read_text(encoding="utf-8"))
        for case in golden:
            lab = case["label"]
            nutrition = {"basis": "per_100ml" if lab["sivi"] == "evet" else "per_100g"}
            for field, key in (("sugars_g", "sekerler_g_100"), ("salt_g", "tuz_g_100")):
                if lab[key].strip():
                    nutrition[field] = float(lab[key].replace(",", "."))
            text = lab["icindekiler"].strip() or "-"
            body = response(self.c, text[:8000], ALL, nutrition)
            e = body["explanation"]
            with self.subTest(source=case["source"]):
                self.assertEqual(guard(e["text_tr"], body["results"], NAMES, mentions=body["mentions"], vocabulary=VOCAB), [])
                self.assertTrue(e["guard_passed"])


class GuardTest(unittest.TestCase):
    """Each rule of 08 §3 on a hand-made text. The guard returns violation codes; [] means the text may be shown."""

    RESULTS = [{"condition_id": "colyak", "outcome": "NOT_SUITABLE", "outcome_label_tr": "Uygun değil",
                "reasons": [{"rule_id": "CEL-01", "rule_type": "presence", "outcome": "NOT_SUITABLE",
                             "detail": "gluten içeren tahıl var (bulunan: buğday unu)", "source": {"document": "eu-1169-2011"}}],
                "missing_inputs": [], "unknown_mentions": [], "coverage": {"active_rules": 4, "note_tr": "x"}},
               {"condition_id": "diyabet", "outcome": "CAUTION", "outcome_label_tr": "Dikkat",
                "reasons": [{"rule_id": "DM-01", "rule_type": "amount", "outcome": "CAUTION",
                             "detail": "şekerler 48 g / 100 g (sınırın üstünde)", "source": {"document": "eu-1924-2006"}}],
                "missing_inputs": [], "unknown_mentions": [], "coverage": {"active_rules": 2, "note_tr": "x"}}]

    def codes(self, text):
        return guard(text, self.RESULTS, NAMES)

    def test_faithful_text_passes(self):
        self.assertEqual(self.codes("Çölyak için Uygun değil: buğday unu var. Diyabet için Dikkat: şekerler 48 g."), [])

    def test_wrong_label_for_a_condition(self):
        self.assertIn("outcome_mismatch", self.codes("Çölyak için Engel bulunmadı. Diyabet için Dikkat."))

    def test_label_itself_is_not_read_as_a_synonym(self):
        self.assertNotIn("outcome_synonym", self.codes("Çölyak için Uygun değil. Diyabet için Dikkat."))

    def test_other_outcome_wording(self):
        self.assertIn("outcome_synonym", self.codes("Çölyak için Uygun değil. Diyabet için Dikkat, ama sorun yok."))

    def test_banned_words(self):
        for word in ("güvenlidir", "zararlıdır", "tetikler", "tedavi eder", "önler", "iyileştirir", "teşhis"):
            with self.subTest(word=word):
                self.assertIn("banned_word", self.codes(f"Çölyak için Uygun değil. Diyabet için Dikkat; {word}."))

    def test_invented_number(self):
        self.assertIn("invented_number", self.codes("Çölyak için Uygun değil. Diyabet için Dikkat: şekerler 52 g."))

    def test_condition_not_in_the_results(self):
        self.assertIn("out_of_scope", self.codes("Çölyak için Uygun değil. Diyabet için Dikkat. Fenilketonüri için Dikkat."))

    def test_any_other_label_in_a_condition_segment(self):
        # The first label is right, a later one is not: still a contradiction of the structured result.
        self.assertIn("outcome_mismatch", self.codes("Çölyak için Uygun değil: içerik Engel bulunmadı. Diyabet için Dikkat."))

    def test_decomposed_unicode_does_not_hide_a_banned_word(self):
        self.assertIn("banned_word", self.codes("Çölyak için Uygun değil. Diyabet için Dikkat; gu\u0308venli."))

    def test_source_id_does_not_authorise_a_quantity(self):
        self.assertIn("invented_number", self.codes("Çölyak için Uygun değil. Diyabet için Dikkat: 2006 g şeker."))
        self.assertEqual(self.codes("Çölyak için Uygun değil. Diyabet için Dikkat: şekerler 48 g (kaynak: eu-1924-2006)."), [])

    def test_ingredient_outside_the_input(self):
        mentions = [{"raw": "buğday unu", "normalized": "buğday unu", "match": {"concept_name_tr": "buğday unu"}}]
        vocab = {"buğday unu", "fındık", "şeker"}
        ok = "Çölyak için Uygun değil: buğday unu var. Diyabet için Dikkat."
        bad = "Çölyak için Uygun değil: buğday unu ve fındık var. Diyabet için Dikkat."
        self.assertEqual(guard(ok, self.RESULTS, NAMES, mentions=mentions, vocabulary=vocab), [])
        self.assertIn("ingredient_out_of_scope", guard(bad, self.RESULTS, NAMES, mentions=mentions, vocabulary=vocab))

    def test_every_condition_in_the_results_must_be_stated(self):
        # Dropping a condition is the quietest contradiction: "Diyabet için Dikkat" alone hides the coeliac warning.
        self.assertIn("missing_condition", self.codes("Diyabet için Dikkat: şekerler 48 g."))

    def test_label_before_the_first_condition_is_unbound(self):
        self.assertIn("outcome_mismatch", self.codes("Sonuç Engel bulunmadı. Çölyak için Uygun değil. Diyabet için Dikkat."))

    def test_a_rule_quoted_word_for_word_is_not_the_writers_claim(self):
        """The reviewed text of CEL-06 says "çölyaklı kişi"; others say "ürün uygunluğu". Neither states a result."""
        said = "etikette glutensiz yulaf var; çoğu çölyaklı kişi tolere eder, ürün uygunluğunu göstermez (bulunan: yulaf)"
        results = [{**self.RESULTS[0], "reasons": [{**self.RESULTS[0]["reasons"][0], "detail": said}]}, self.RESULTS[1]]
        self.assertEqual(guard(f"Çölyak için Uygun değil: {said}. Diyabet için Dikkat.", results, NAMES), [])
        self.assertIn("outcome_synonym", guard("Çölyak için Uygun değil: ürün uygunluğu var. Diyabet için Dikkat.", results, NAMES))
        self.assertIn("outcome_mismatch", guard(f"Çölyak: {said}. Diyabet için Dikkat.", results, NAMES))

    def test_a_label_inside_a_quoted_reason_still_counts(self):
        said = "bulunan: engel bulunmadı"
        results = [{**self.RESULTS[0], "reasons": [{**self.RESULTS[0]["reasons"][0], "detail": said}]}, self.RESULTS[1]]
        self.assertIn("outcome_mismatch", guard(f"Çölyak için Uygun değil: {said}. Diyabet için Dikkat.", results, NAMES))

    def test_too_long(self):
        self.assertIn("too_long", self.codes("Çölyak için Uygun değil. Diyabet için Dikkat. " + "a" * SETTINGS.max_length))


class TemplateFilesTest(unittest.TestCase):
    def test_templates_contain_no_banned_word_and_only_known_slots(self):
        slots = {"durum", "sonuc", "gerekce", "kaynak", "eksik", "ifadeler"}
        files = sorted(TEMPLATES.glob("*.tr.txt"))
        self.assertTrue(files)
        for f in files:
            text = f.read_text(encoding="utf-8")
            with self.subTest(file=f.name):
                self.assertLessEqual(set(re.findall(r"{(\w+)}", text)), slots)
                self.assertFalse([w for w in SETTINGS.banned if re.search(rf"(?i)\b{re.escape(w)}", text)])

    def test_every_outcome_has_a_fallback_template(self):
        for outcome in ("NOT_SUITABLE", "CAUTION", "NO_ISSUE_FOUND", "UNVERIFIED"):
            self.assertTrue((TEMPLATES / f"{outcome}.tr.txt").is_file(), outcome)


class SettingsFileTest(unittest.TestCase):
    def test_packaged_default_matches_the_data_file(self):
        data = (pathlib.Path(__file__).resolve().parents[1] / "data" / "config" / "aciklama.toml").read_text(encoding="utf-8")
        packaged = (TEMPLATES.parent / "aciklama.default.toml").read_text(encoding="utf-8")
        self.assertEqual(packaged.split("\n", 1)[1], data)

    def test_service_starts_on_a_data_bundle_without_the_settings_file(self):
        import shutil, tempfile
        from unittest import mock
        from fastapi.testclient import TestClient
        from api_fixtures import DRAFT_ROWS, conditions_file
        from nutriscan import config
        from nutriscan.api import create_app
        root = pathlib.Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, root)
        shutil.copytree(config.data_dir(), root / "data")
        (root / "data" / "config" / "aciklama.toml").unlink()
        path = conditions_file()
        self.addCleanup(path.unlink)
        with mock.patch.dict("os.environ", {"NUTRISCAN_DATA_DIR": str(root / "data")}):
            c = TestClient(create_app(rules=DRAFT_ROWS, conditions_path=path, dictionary=DICTIONARY, rate_limit_per_minute=0))
            body = response(c, "İçindekiler: şeker.", ["colyak"])
        self.assertTrue(body["explanation"]["text_tr"])


class ApiExplanationTest(unittest.TestCase):
    def setUp(self):
        self.c, path = client(reviewed_rows())
        self.addCleanup(path.unlink)

    def test_response_carries_a_template_explanation(self):
        body = response(self.c, "İçindekiler: buğday unu.", ["colyak"])
        self.assertEqual(body["explanation"]["generator"], "template")
        self.assertTrue(body["explanation"]["guard_passed"])
        self.assertIn("Çölyak için Uygun değil", body["explanation"]["text_tr"])

    def test_condition_without_active_rules_is_not_told_to_edit_the_label(self):
        c, path = client()                      # product mode: today no active row
        self.addCleanup(path.unlink)
        text = response(c, "İçindekiler: şeker.", ["colyak"])["explanation"]["text_tr"]
        self.assertIn("incelediği bir kural yok", text)
        self.assertNotIn("düzeltebilirsiniz", text)

    def test_explain_false_still_returns_the_template(self):
        body = response(self.c, "İçindekiler: buğday unu.", ["colyak"], explain=False)
        self.assertEqual(body["explanation"]["generator"], "template")


if __name__ == "__main__":
    unittest.main()
