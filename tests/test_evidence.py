"""Evidence references are attached to matched concepts and never influence health outcomes."""
import unittest

from api_fixtures import client


CTD_REFERENCE = {
    "evidence_id": "fixture-ctd-E102-colyak",
    "concept_id": "E102",
    "source": "CTD",
    "scope": "condition_specific",
    "condition_id": "colyak",
    "relation": "curated_association_reference",
    "url": "https://example.org/ctd/E102-colyak",
    "source_version": "fixture-1",
}
JECFA_REFERENCE = {
    "evidence_id": "fixture-jecfa-E102",
    "concept_id": "E102",
    "source": "JECFA",
    "scope": "additive_general",
    "condition_id": "",
    "relation": "evaluation_record_reference",
    "url": "https://example.org/jecfa/E102",
    "source_version": "fixture-1",
}


class EvidenceApiTest(unittest.TestCase):
    def setUp(self):
        self.c, path = client(evidence_rows=[CTD_REFERENCE, JECFA_REFERENCE])
        self.addCleanup(path.unlink)

    def test_checked_in_catalog_exposes_only_research_links_for_e102(self):
        product_client, path = client()
        self.addCleanup(path.unlink)
        body = product_client.post("/v1/analyses", json={
            "ingredients_text": "İçindekiler: renklendirici (E102).",
            "conditions": ["colyak"],
        }).json()
        additive = next(m for m in body["mentions"] if m["match"]["concept_id"] == "E102")
        self.assertEqual([record["source"] for record in additive["evidence"]], ["CTD", "JECFA"])
        self.assertTrue(all(record["scope"] == "additive_general" and record["condition_id"] is None
                            for record in additive["evidence"]))

    def test_evidence_is_attached_to_the_matched_concept_mention(self):
        body = self.c.post("/v1/analyses", json={
            "ingredients_text": "İçindekiler: renklendirici (E102), şeker.",
            "conditions": ["colyak"],
        }).json()
        additive = next(m for m in body["mentions"] if m["match"]["concept_id"] == "E102")
        self.assertEqual(additive["evidence"], [
            {"evidence_id": "fixture-ctd-E102-colyak", "concept_id": "E102", "source": "CTD", "scope": "condition_specific", "condition_id": "colyak",
             "relation": "curated_association_reference", "url": CTD_REFERENCE["url"],
             "source_version": "fixture-1"},
            {"evidence_id": "fixture-jecfa-E102", "concept_id": "E102", "source": "JECFA", "scope": "additive_general", "condition_id": None,
             "relation": "evaluation_record_reference", "url": JECFA_REFERENCE["url"],
             "source_version": "fixture-1"},
        ])
        sugar = next(m for m in body["mentions"] if m["match"]["concept_id"] == "en:sugar")
        self.assertEqual(sugar["evidence"], [])

    def test_condition_specific_evidence_is_filtered_to_requested_conditions(self):
        body = self.c.post("/v1/analyses", json={
            "ingredients_text": "İçindekiler: renklendirici (E102).",
            "conditions": ["diyabet"],
        }).json()
        additive = next(m for m in body["mentions"] if m["match"]["concept_id"] == "E102")
        self.assertEqual([item["source"] for item in additive["evidence"]], ["JECFA"])

    def test_evidence_does_not_change_any_condition_result(self):
        payload = {"ingredients_text": "İçindekiler: renklendirici (E102), şeker.",
                   "nutrition": {"basis": "per_100g", "sugars_g": 48},
                   "conditions": ["colyak", "diyabet"]}
        with_evidence = self.c.post("/v1/analyses", json=payload).json()
        no_evidence_client, path = client(evidence_rows=[])
        self.addCleanup(path.unlink)
        without_evidence = no_evidence_client.post("/v1/analyses", json=payload).json()
        self.assertEqual(with_evidence["results"], without_evidence["results"])

    def test_nonchemical_mentions_have_an_empty_evidence_list(self):
        body = self.c.post("/v1/analyses", json={
            "ingredients_text": "İçindekiler: şeker.", "conditions": ["colyak"],
        }).json()
        self.assertTrue(body["mentions"])
        self.assertTrue(all(mention["evidence"] == [] for mention in body["mentions"]))


if __name__ == "__main__":
    unittest.main()
