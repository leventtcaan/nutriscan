"""From a recorded decision to a server's answer: what two people approve in the review tool (data/onay.py) is read in
production, and what one of them objects to is not. Test data only: the copies live in a temporary folder."""
import unittest

from fastapi.testclient import TestClient

from nutriscan.api import create_app
from nutriscan.matching import Dictionary
from test_api_settings import SERVER, environment
from test_onay import HILAL, OZAN, OnayCase, onay


class ApprovalReachesProductionTest(OnayCase):
    def row(self, kind, **cells):
        [row] = [r for r in self.rows(kind) if all(r[k] == v for k, v in cells.items())]
        return row

    def decide(self, person, kind, word=onay.YES, **cells):
        row = self.row(kind, **cells)
        before = onay.times_decided(onay.read_log(self.data), person, kind, onay.row_key(onay.TABLES[kind], row),
                                    self.answer(kind, row)["icerik"])
        return self.apply(person, self.answer(kind, row, word, onceki=before))

    def read(self, text):
        """What production says about each expression, over HTTP."""
        with environment(**SERVER, NUTRISCAN_DATA_DIR=str(self.data)):
            body = TestClient(create_app()).post("/v1/analyses", json={"ingredients_text": text, "conditions": ["colyak"]}).json()
        return {m["raw"]: (m["match"]["method"], m["match"]["concept_id"], m["match"]["concept_name_tr"]) for m in body["mentions"]}

    def test_a_spelling_is_read_only_after_two_people_and_not_after_an_objection(self):
        cells = {"metin": "yulaf içeceği"}
        self.assertNotEqual(self.read("yulaf içeceği")["yulaf içeceği"][1], "en:oat-milk")
        self.decide(HILAL, "yazim", **cells)
        self.assertNotEqual(self.read("yulaf içeceği")["yulaf içeceği"][1], "en:oat-milk")          # one person is not enough
        self.decide(OZAN, "yazim", **cells)
        self.assertEqual(self.read("yulaf içeceği")["yulaf içeceği"][:2], ("exact", "en:oat-milk"))
        self.decide(OZAN, "yazim", onay.NO, **cells)
        self.assertNotEqual(self.read("yulaf içeceği")["yulaf içeceği"][1], "en:oat-milk")          # the objection takes it back

    def test_a_parent_link(self):
        cells = {"kavram_id": "en:rye-flour", "ust_id": "en:rye"}
        for person in (HILAL, OZAN):
            self.assertTrue(Dictionary(self.data, include_drafts=False).link_pending("en:rye-flour"))
            self.decide(person, "bag", **cells)
        dictionary = Dictionary(self.data, include_drafts=False)
        self.assertIn("en:rye", dictionary.ancestors("en:rye-flour"))
        self.assertFalse(dictionary.link_pending("en:rye-flour"))
        self.decide(HILAL, "bag", onay.NO, **cells)
        self.assertTrue(Dictionary(self.data, include_drafts=False).link_pending("en:rye-flour"))     # back to "not settled"

    def test_a_turkish_name(self):
        self.assertIsNone(self.read("tree nut")["tree nut"][2])
        for person in (HILAL, OZAN):
            self.decide(person, "ad", kavram_id="en:tree-nut")
        self.assertEqual(self.read("tree nut")["tree nut"][2], "sert kabuklu meyve")

    def test_a_team_concept_needs_its_name_and_its_spelling(self):
        for person in (HILAL, OZAN):
            self.decide(person, "yazim", metin="laktozsuz süt")
        self.assertEqual(self.read("laktozsuz süt")["laktozsuz süt"][0], "unknown")
        for person in (HILAL, OZAN):
            self.decide(person, "ad", kavram_id="ekip:laktozsuz-sut")
        self.assertEqual(self.read("laktozsuz süt")["laktozsuz süt"], ("exact", "ekip:laktozsuz-sut", "laktozsuz süt ürünü"))


if __name__ == "__main__":
    unittest.main()
