"""Every reason names the mentions that triggered it (#57): Reason.mention_ids in openapi.yaml.

The app's "Neden?" screen highlights these; the same text can occur twice on a label, so matching by text is not enough.
"""
import json
import pathlib
import unittest

from api_fixtures import CONDITIONS_ROWS, client, reviewed_rows

ALL = [row["durum_id"] for row in CONDITIONS_ROWS]
GOLDEN = pathlib.Path(__file__).resolve().parent / "golden" / "prototype_v0.json"


class ReasonMentionsTest(unittest.TestCase):
    def setUp(self):
        self.c, path = client(reviewed_rows())
        self.addCleanup(path.unlink)

    def analyse(self, text, conditions, nutrition=None):
        body = {"ingredients_text": text, "conditions": conditions}
        if nutrition:
            body["nutrition"] = nutrition
        r = self.c.post("/v1/analyses", json=body)
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def reason(self, body, condition, rule_id):
        result = next(r for r in body["results"] if r["condition_id"] == condition)
        return next(x for x in result["reasons"] if x["rule_id"] == rule_id)

    def ids(self, body, raw):
        return [m["id"] for m in body["mentions"] if m["raw"] == raw]

    def test_presence_reason_points_at_the_mention(self):
        body = self.analyse("İçindekiler: buğday unu, şeker.", ["colyak"])
        self.assertEqual(self.reason(body, "colyak", "CEL-01")["mention_ids"], self.ids(body, "buğday unu"))

    def test_same_text_twice_gives_both_ids(self):
        body = self.analyse("İçindekiler: buğday unu, şeker, buğday unu.", ["colyak"])
        self.assertEqual(self.reason(body, "colyak", "CEL-01")["mention_ids"], ["m1", "m3"])

    def test_sub_ingredient_keeps_its_own_id(self):
        body = self.analyse("İçindekiler: bisküvi (buğday unu, şeker), tuz.", ["colyak"])
        self.assertEqual(self.reason(body, "colyak", "CEL-01")["mention_ids"], ["m1.1"])

    def test_may_contain_reason(self):
        body = self.analyse("İçindekiler: şeker. Eser miktarda buğday içerebilir.", ["colyak"])
        self.assertEqual(self.reason(body, "colyak", "CEL-02")["mention_ids"], self.ids(body, "buğday"))

    def test_may_contain_fallback_raise(self):
        # D4: lactose has no may-contain row; the raise points at the "süt" may-contain mention.
        body = self.analyse("İçindekiler: şeker. Eser miktarda süt içerebilir.", ["laktoz_intoleransi"])
        raise_ = self.reason(body, "laktoz_intoleransi", "-")
        self.assertEqual(raise_["mention_ids"], self.ids(body, "süt"))

    def test_unknown_mention_raise(self):
        # D3: the unrecognised ingredient made the result uncertain.
        body = self.analyse("İçindekiler: şeker, qxzvjwq.", ["laktoz_intoleransi"])
        self.assertEqual(self.reason(body, "laktoz_intoleransi", "-")["mention_ids"], self.ids(body, "qxzvjwq"))

    def test_reasons_without_a_mention_carry_an_empty_list(self):
        body = self.analyse("İçindekiler: şeker.", ["diyabet", "hipertansiyon", "colyak"], {"basis": "per_100g", "sugars_g": 48})
        for condition, rule_id in (("diyabet", "DM-01"), ("hipertansiyon", "HT-02"), ("colyak", "CEL-04")):
            with self.subTest(rule=rule_id):
                self.assertEqual(self.reason(body, condition, rule_id)["mention_ids"], [])

    def test_every_id_exists_in_the_response_for_every_golden_label(self):
        for case in json.loads(GOLDEN.read_text(encoding="utf-8")):
            text = case["label"]["icindekiler"].strip() or "-"
            body = self.analyse(text, ALL)
            known = {m["id"] for m in body["mentions"]}
            with self.subTest(source=case["source"]):
                for result in body["results"]:
                    for reason in result["reasons"]:
                        self.assertLessEqual(set(reason["mention_ids"]), known)


if __name__ == "__main__":
    unittest.main()
