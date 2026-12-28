"""Behaviour of the analysis API (#17): docs/tasarim/03-api-sozlesmesi.md and openapi.yaml."""
import logging
import os
import unittest
import uuid
from unittest.mock import patch

from api_fixtures import CONDITIONS_ROWS, client, reviewed_rows

DISCLAIMER = "Bu bilgi tıbbi tavsiye değildir; teşhis ya da tedavi amacı taşımaz."
PROBLEM = "application/problem+json"


def analyse(c, text, conditions, nutrition=None, **extra):
    body = {"ingredients_text": text, "conditions": conditions, **extra}
    if nutrition is not None:
        body["nutrition"] = nutrition
    return c.post("/v1/analyses", json=body)


class ApiTestCase(unittest.TestCase):
    rules = None

    def setUp(self):
        self.c, path = client(self.rules)
        self.addCleanup(path.unlink)

    def result(self, text, condition, nutrition=None):
        r = analyse(self.c, text, [condition], nutrition)
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()["results"][0]


class OnDeviceOcrTest(ApiTestCase):
    def test_legacy_cloud_settings_do_not_enable_photo_upload(self):
        with patch.dict(os.environ, {
            "GOOGLE_CLOUD_VISION_API_KEY": "unused-test-key",
            "NUTRISCAN_OCR_ALLOWED_NETWORK": "127.0.0.0/8",
        }):
            c, path = client(self.rules)
            self.addCleanup(path.unlink)
            self.addCleanup(c.close)
            self.assertNotIn("/v1/ocr", c.get("/openapi.json").json()["paths"])
            self.assertEqual(c.post("/v1/ocr", json={"image_base64": "unused"}).status_code, 404)
            self.assertEqual(analyse(c, "İçindekiler: şeker.", ["colyak"]).status_code, 200)


class ProductModeTest(ApiTestCase):
    """The API never uses draft rows (audit B1, K6): with today's table every condition is UNVERIFIED."""

    def test_every_condition_is_unverified_with_zero_active_rules(self):
        ids = [row["durum_id"] for row in CONDITIONS_ROWS]
        r = analyse(self.c, "İçindekiler: buğday unu, şeker.", ids, {"basis": "per_100g", "sugars_g": 48})
        self.assertEqual(r.status_code, 200)
        for res in r.json()["results"]:
            self.assertEqual((res["outcome"], res["outcome_label_tr"]), ("UNVERIFIED", "Doğrulanamadı"))
            self.assertEqual(res["coverage"]["active_rules"], 0)

    def test_response_envelope(self):
        a = analyse(self.c, "İçindekiler: şeker.", ["colyak"]).json()
        b = analyse(self.c, "İçindekiler: şeker.", ["colyak"]).json()
        self.assertEqual(str(uuid.UUID(a["request_id"])), a["request_id"])
        self.assertNotEqual(a["request_id"], b["request_id"])
        self.assertEqual(a["disclaimer"], DISCLAIMER)
        self.assertEqual(set(a["versions"]) >= {"service", "kb", "rules", "thresholds"}, True)


class ReviewedRulesTest(ApiTestCase):
    rules = [{**r, "kaynak_url": "https://eur-lex.europa.eu/eli/reg/2011/1169/oj/eng"} if r["kural_id"] == "CEL-01" else r
             for r in reviewed_rows()]

    def test_presence_rule_maps_to_api_codes(self):
        res = self.result("İçindekiler: buğday unu, şeker.", "colyak")
        self.assertEqual((res["condition_id"], res["outcome"], res["outcome_label_tr"]), ("colyak", "NOT_SUITABLE", "Uygun değil"))
        reason = res["reasons"][0]
        self.assertEqual((reason["rule_id"], reason["rule_type"], reason["outcome"]), ("CEL-01", "presence", "NOT_SUITABLE"))
        self.assertIn("buğday unu", reason["detail"])
        row = next(r for r in self.rules if r["kural_id"] == "CEL-01")
        self.assertEqual(reason["source"]["document"], row.get("kaynak_baslik") or row["kaynak_id"])

    def test_source_url_is_given_when_the_catalog_has_one(self):
        res = self.result("İçindekiler: buğday unu, şeker.", "colyak")
        self.assertEqual(res["reasons"][0]["source"].get("url"), "https://eur-lex.europa.eu/eli/reg/2011/1169/oj/eng")

    def test_coverage_counts_active_rules_and_carries_the_note(self):
        res = self.result("İçindekiler: şeker.", "colyak")
        self.assertEqual(res["coverage"]["active_rules"], 4)
        self.assertEqual(res["coverage"]["note_tr"], CONDITIONS_ROWS[0]["kapsam_notu_tr"])

    def test_nutrition_basis_selects_the_solid_or_liquid_band(self):
        text = "İçindekiler: şeker, su."
        self.assertEqual(self.result(text, "diyabet", {"basis": "per_100g", "sugars_g": 3})["outcome"], "NO_ISSUE_FOUND")
        liquid = self.result(text, "diyabet", {"basis": "per_100ml", "sugars_g": 3})
        self.assertEqual(liquid["outcome"], "CAUTION")
        self.assertEqual(liquid["reasons"][0]["rule_type"], "amount")

    def test_salt_and_sodium_fields(self):
        text = "İçindekiler: tuz, su."
        self.assertEqual(self.result(text, "hipertansiyon", {"basis": "per_100g", "salt_g": 0.301})["outcome"], "CAUTION")
        self.assertEqual(self.result(text, "hipertansiyon", {"basis": "per_100g", "sodium_g": 0.05})["outcome"], "NO_ISSUE_FOUND")

    def test_missing_nutrition_is_listed_with_api_field_names(self):
        text = "İçindekiler: şeker."
        diabetes = self.result(text, "diyabet")
        self.assertEqual((diabetes["outcome"], diabetes["missing_inputs"]), ("UNVERIFIED", ["sugars_g"]))
        self.assertEqual(self.result(text, "hipertansiyon", {"basis": "per_100g"})["missing_inputs"], ["sodium_g"])
        self.assertEqual(self.result(text, "colyak")["missing_inputs"], [])

    def test_unknown_mentions_are_listed_only_where_they_made_the_result_uncertain(self):
        body = analyse(self.c, "İçindekiler: şeker, qxzvjwq.", ["laktoz_intoleransi", "diyabet"],
                       {"basis": "per_100g", "sugars_g": 1}).json()
        unknown_id = next(m["id"] for m in body["mentions"] if m["raw"] == "qxzvjwq")
        lactose, diabetes = body["results"]
        self.assertEqual((lactose["outcome"], lactose["unknown_mentions"]), ("UNVERIFIED", [unknown_id]))
        self.assertEqual(diabetes["unknown_mentions"], [])

    def test_unknown_mentions_are_listed_when_nothing_was_recognised(self):
        body = analyse(self.c, "İçindekiler: qxzvjwq.", ["diyabet"], {"basis": "per_100g", "sugars_g": 1}).json()
        unknown_id = body["mentions"][0]["id"]
        self.assertEqual((body["results"][0]["outcome"], body["results"][0]["unknown_mentions"]), ("UNVERIFIED", [unknown_id]))

    def test_uncertainty_raise_is_a_reason(self):
        res = self.result("İçindekiler: 12.", "laktoz_intoleransi")
        self.assertEqual(res["outcome"], "UNVERIFIED")
        self.assertIn("uncertainty", [r["rule_type"] for r in res["reasons"]])

    def test_ambiguous_may_contain_mention_is_listed_as_unknown(self):
        body = analyse(self.c, "İçindekiler: tuz. Karoten içerebilir. Glutensiz.", ["colyak"]).json()
        karoten = next(m["id"] for m in body["mentions"] if m["normalized"] == "karoten")
        self.assertEqual((body["results"][0]["outcome"], body["results"][0]["unknown_mentions"]), ("UNVERIFIED", [karoten]))

    def test_results_follow_request_order(self):
        body = analyse(self.c, "İçindekiler: şeker.", ["laktoz_intoleransi", "colyak", "diyabet"]).json()
        self.assertEqual([r["condition_id"] for r in body["results"]], ["laktoz_intoleransi", "colyak", "diyabet"])


class RetiredRulesTest(ApiTestCase):
    rules = [{**r, "durum_satir": "emekli"} if r["kural_id"] == "CKD-02" else r for r in reviewed_rows()]

    def test_retired_rows_are_not_counted_as_drafts(self):
        kidney = next(c for c in self.c.get("/v1/conditions").json()["conditions"] if c["condition_id"] == "kronik_bobrek")
        self.assertEqual((kidney["active_rules"], kidney["draft_rules"]), (0, 2))


class MentionsTest(ApiTestCase):
    def test_ids_parents_kinds_and_matches(self):
        body = analyse(self.c, "İçindekiler: renklendirici (E102), şeker. Eser miktarda süt içerebilir.", ["colyak"]).json()
        got = [(m["id"], m["raw"], m["kind"], m.get("parent_id"), m["match"]["method"]) for m in body["mentions"]]
        self.assertEqual(got, [
            ("m1", "renklendirici", "ingredient", None, "exact"),
            ("m1.1", "E102", "ingredient", "m1", "e_code"),
            ("m2", "şeker", "ingredient", None, "exact"),
            ("m3", "süt", "may_contain", None, "exact"),
        ])
        sugar = body["mentions"][2]
        self.assertEqual((sugar["normalized"], sugar["match"]["concept_id"]), ("şeker", "en:sugar"))
        self.assertTrue(sugar["match"]["concept_name_tr"])


    def test_ambiguous_match_lists_its_candidates(self):
        body = analyse(self.c, "İçindekiler: tuz, karoten.", ["colyak"]).json()
        match = body["mentions"][1]["match"]
        self.assertEqual((match["method"], match["concept_id"]), ("ambiguous", None))
        self.assertEqual([c["concept_id"] for c in match["candidates"]], ["E160A", "en:carotene"])
        self.assertNotIn("candidates", body["mentions"][0]["match"])

    def test_candidate_list_respects_the_contract_limit(self):
        body = analyse(self.c, "İçindekiler: cream with milk fat.", ["colyak"]).json()
        self.assertLessEqual(len(body["mentions"][0]["match"]["candidates"]), 5)

    def test_app_reads_the_language_patterns_at_startup(self):
        import pathlib, tempfile
        from unittest import mock
        from api_fixtures import client
        from nutriscan import text as text_module
        from rule_fixture import copy_data_with_fixture
        text_module.load_patterns()                                   # a warm cache from an earlier app or request
        with tempfile.TemporaryDirectory() as tmp:
            data = copy_data_with_fixture(pathlib.Path(tmp))
            path = data / "sozluk" / "dil_kaliplari.toml"
            path.write_text(path.read_text(encoding="utf-8").replace('"bulunabilir"', '"bulunabilir", "barındırabilir"', 1),
                            encoding="utf-8")
            try:
                with mock.patch.dict("os.environ", {"NUTRISCAN_DATA_DIR": str(data)}):
                    c, conditions = client()
                    body = analyse(c, "İçindekiler: şeker. Süt barındırabilir.", ["colyak"]).json()
                    conditions.unlink()
            finally:
                text_module.reload_patterns()
        self.assertEqual([m["kind"] for m in body["mentions"]], ["ingredient", "may_contain"])


class ErrorsTest(ApiTestCase):
    def assertProblem(self, r, status):
        self.assertEqual(r.status_code, status, r.text)
        self.assertTrue(r.headers["content-type"].startswith(PROBLEM), r.headers["content-type"])
        body = r.json()
        self.assertEqual(body["status"], status)
        self.assertTrue(body["title"])

    def test_unknown_condition(self):
        self.assertProblem(analyse(self.c, "İçindekiler: şeker.", ["astim"]), 422)

    def test_invalid_bodies(self):
        cases = {
            "empty text": {"ingredients_text": "", "conditions": ["colyak"]},
            "text too long": {"ingredients_text": "a" * 8001, "conditions": ["colyak"]},
            "no conditions": {"ingredients_text": "şeker", "conditions": []},
            "duplicate conditions": {"ingredients_text": "şeker", "conditions": ["colyak", "colyak"]},
            "bad condition id": {"ingredients_text": "şeker", "conditions": ["Colyak!"]},
            "extra field": {"ingredients_text": "şeker", "conditions": ["colyak"], "user_id": "x"},
            "nutrition without basis": {"ingredients_text": "şeker", "conditions": ["colyak"], "nutrition": {"sugars_g": 1}},
            "negative sugar": {"ingredients_text": "şeker", "conditions": ["colyak"], "nutrition": {"basis": "per_100g", "sugars_g": -1}},
            "unknown locale": {"ingredients_text": "şeker", "conditions": ["colyak"], "locale": "en-US"},
        }
        for name, body in cases.items():
            with self.subTest(name):
                self.assertProblem(self.c.post("/v1/analyses", json=body), 422)

    def test_error_never_echoes_the_label_text(self):
        secret = "qzechotokenzq"
        for body in ({"ingredients_text": secret * 700, "conditions": ["colyak"]},
                     {"ingredients_text": secret, "conditions": ["colyak"], "locale": "en-US"},
                     {"ingredients_text": secret, "conditions": ["astim"]}):
            with self.subTest(keys=sorted(body)):
                r = self.c.post("/v1/analyses", json=body)
                self.assertEqual(r.status_code, 422)
                self.assertNotIn(secret, r.text)

    def test_body_over_64_kb(self):
        r = self.c.post("/v1/analyses", content=b'{"ingredients_text": "' + b"a" * 70_000 + b'", "conditions": ["colyak"]}',
                        headers={"content-type": "application/json"})
        self.assertProblem(r, 413)


class RateLimitTest(unittest.TestCase):
    """03 §3.2: too many analyses from one client → 429 problem+json with Retry-After; other endpoints unaffected."""

    def setUp(self):
        from fastapi.testclient import TestClient
        from api_fixtures import DICTIONARY, DRAFT_ROWS, conditions_file
        from nutriscan.api import create_app
        path = conditions_file()
        self.addCleanup(path.unlink)
        self.c = TestClient(create_app(rules=DRAFT_ROWS, conditions_path=path, dictionary=DICTIONARY, rate_limit_per_minute=2))

    def test_third_analysis_in_a_minute_is_refused(self):
        codes = [analyse(self.c, "İçindekiler: şeker.", ["colyak"]).status_code for _ in range(3)]
        self.assertEqual(codes, [200, 200, 429])
        r = analyse(self.c, "İçindekiler: şeker.", ["colyak"])
        self.assertTrue(r.headers["content-type"].startswith(PROBLEM))
        self.assertEqual(r.json()["status"], 429)
        self.assertGreater(int(r.headers["retry-after"]), 0)
        self.assertEqual(self.c.get("/healthz").status_code, 200)

    def test_quota_applies_before_the_body_is_parsed(self):
        for _ in range(2):
            analyse(self.c, "şeker", ["colyak"])
        r = self.c.post("/v1/analyses", content=b"{not json", headers={"content-type": "application/json"})
        self.assertEqual(r.status_code, 429)

    def test_limit_comes_from_the_environment_by_default(self):
        from unittest import mock
        from api_fixtures import DICTIONARY, DRAFT_ROWS, conditions_file
        from fastapi.testclient import TestClient
        from nutriscan.api import create_app
        path = conditions_file()
        self.addCleanup(path.unlink)
        with mock.patch.dict("os.environ", {"NUTRISCAN_RATE_LIMIT_PER_MINUTE": "1"}):
            c = TestClient(create_app(rules=DRAFT_ROWS, conditions_path=path, dictionary=DICTIONARY))
        self.assertEqual([analyse(c, "şeker", ["colyak"]).status_code for _ in range(2)], [200, 429])


class RateLimiterUnitTest(unittest.TestCase):
    def limiter(self, per_minute=2):
        from nutriscan.api.app import _RateLimiter
        self.now = 0.0
        return _RateLimiter(per_minute, clock=lambda: self.now)

    def test_window_slides(self):
        lim = self.limiter()
        self.assertEqual([lim.retry_after("a") for _ in range(3)], [None, None, 60])
        self.now = 30
        self.assertEqual(lim.retry_after("a"), 30)
        self.now = 60
        self.assertIsNone(lim.retry_after("a"))

    def test_idle_clients_are_forgotten(self):
        lim = self.limiter()
        for i in range(100):
            lim.retry_after(f"client-{i}")
        self.now = 61
        lim.retry_after("late")
        self.assertEqual(set(lim._hits), {"late"})

    def test_zero_disables_and_negative_is_rejected(self):
        self.assertIsNone(self.limiter(0).retry_after("a"))
        with self.assertRaises(ValueError):
            self.limiter(-1)


class ConditionsAndVersionTest(ApiTestCase):
    rules = reviewed_rows()

    def test_conditions_come_from_the_conditions_file(self):
        body = self.c.get("/v1/conditions").json()
        self.assertEqual([c["condition_id"] for c in body["conditions"]], [r["durum_id"] for r in CONDITIONS_ROWS])
        coeliac, diabetes, kidney = body["conditions"][:3]
        self.assertEqual((coeliac["name_tr"], coeliac["active_rules"], coeliac["draft_rules"]), ("Çölyak", 4, 0))
        self.assertEqual((kidney["active_rules"], kidney["draft_rules"]), (0, 3))
        self.assertEqual(diabetes["required_nutrition"], ["sugars_g"])
        self.assertEqual(kidney["required_nutrition"], ["sodium_g"])

    def test_version_changes_with_the_active_rule_set(self):
        mine = self.c.get("/v1/version").json()
        other, path = client(reviewed_rows(("colyak",)))
        self.addCleanup(path.unlink)
        self.assertEqual(mine["service"], "0.1.0")
        self.assertNotEqual(mine["rules"], other.get("/v1/version").json()["rules"])
        self.assertEqual(mine["kb"], other.get("/v1/version").json()["kb"])

    def test_health(self):
        body = self.c.get("/healthz").json()
        self.assertEqual(body["status"], "ok")
        self.assertLessEqual(set(body["dependencies"].values()), {"ok", "unavailable", "disabled"})


class VersionTest(unittest.TestCase):
    def test_revision_from_the_environment_when_there_is_no_git(self):
        from unittest import mock
        from nutriscan.api import versions
        with mock.patch.dict("os.environ", {"NUTRISCAN_GIT_REVISION": "abc1234"}):
            self.assertEqual(versions._git_revision(), "abc1234")


class PrivacyTest(ApiTestCase):
    """K1 / NFR-4: label text is never logged."""

    def test_request_text_is_not_logged(self):
        secret = "qzprivacytokenzq"
        records = []
        handler = logging.Handler(level=logging.DEBUG)
        handler.emit = records.append
        root = logging.getLogger()
        old_level = root.level
        root.addHandler(handler)
        root.setLevel(logging.DEBUG)
        self.addCleanup(root.removeHandler, handler)
        self.addCleanup(root.setLevel, old_level)
        analyse(self.c, f"İçindekiler: {secret}, şeker.", ["colyak"])
        analyse(self.c, secret, ["astim"])
        self.assertTrue(all(secret not in r.getMessage() for r in records))


if __name__ == "__main__":
    unittest.main()
