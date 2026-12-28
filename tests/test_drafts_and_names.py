"""Unreviewed dictionary rows (spellings, parent links, Turkish names, team concepts) work on a developer's computer and
in the demo, never on a server. And an English name is never shown as Turkish."""
import csv
import unittest

from fastapi.testclient import TestClient

from nutriscan import config
from nutriscan.api import create_app
from nutriscan.api.settings import SettingsError
from nutriscan.matching import Dictionary
from nutriscan.matching.lexical import is_reviewed
from nutriscan.pipeline import analyze
from nutriscan.rules import load_rules
from test_api_settings import SERVER, environment

DRAFTS, REVIEWED = Dictionary(), Dictionary(include_drafts=False)
RULES = load_rules(include_drafts=True)


def outcome(text, condition, dictionary):
    return analyze(text, {}, False, [condition], dictionary=dictionary, rules=RULES, include_drafts=True).results[condition]["sonuc"]


class ServerTest(unittest.TestCase):
    def mentions(self, app, text):
        body = TestClient(app).post("/v1/analyses", json={"ingredients_text": text, "conditions": ["colyak"]}).json()
        return {m["raw"]: m["match"] for m in body["mentions"]}

    def test_a_draft_spelling_is_unknown_in_production(self):
        text = "yulaf içeceği, buğday unu"
        self.assertEqual(self.mentions(create_app(rate_limit_per_minute=0), text)["yulaf içeceği"]["concept_id"], "en:oat-milk")
        for name in ("staging", "production"):
            with self.subTest(name), environment(**{**SERVER, "NUTRISCAN_ENV": name}):
                found = self.mentions(create_app(), text)
                self.assertNotEqual(found["yulaf içeceği"]["concept_id"], "en:oat-milk")     # the oats it names may still be seen
                self.assertEqual(found["buğday unu"]["concept_id"], "en:wheat-flour")       # the OFF import is not a draft

    def test_a_server_does_not_accept_a_dictionary_with_drafts(self):
        with environment(**SERVER):
            with self.assertRaises(SettingsError):
                create_app(dictionary=DRAFTS)
            create_app(dictionary=REVIEWED)

    def test_the_demo_reads_drafts(self):
        with environment(NUTRISCAN_ENV="demo"):
            self.assertEqual(self.mentions(create_app(), "yulaf içeceği")["yulaf içeceği"]["concept_id"], "en:oat-milk")


class PendingLinkTest(unittest.TestCase):
    def test_a_waiting_link_is_not_reported_as_unread_text(self):
        """The app offers to correct unread text; "çavdar unu" was read, so there is nothing to correct."""
        from api_fixtures import reviewed_rows
        body = TestClient(create_app(rules=reviewed_rows(), dictionary=REVIEWED, rate_limit_per_minute=0)).post(
            "/v1/analyses", json={"ingredients_text": "Çavdar unu, tuz. Glutensiz.", "conditions": ["colyak"]}).json()
        [result] = body["results"]
        self.assertEqual((result["outcome"], result["unknown_mentions"]), ("UNVERIFIED", []))
        reason = result["reasons"][-1]
        self.assertEqual((reason["rule_type"], reason["mention_ids"]), ("uncertainty", ["m1"]))
        self.assertIn("onay bekleyen", reason["detail"])

    def test_the_version_tells_drafts_from_reviewed_data(self):
        def kb(dictionary):
            return TestClient(create_app(dictionary=dictionary)).get("/v1/version").json()["kb"]
        self.assertEqual(kb(DRAFTS), f"{kb(REVIEWED)}+taslak")


class ReviewedOnlyTest(unittest.TestCase):
    def test_links_names_and_team_concepts_are_left_out(self):
        self.assertIn("en:rye", DRAFTS.ancestors("en:rye-flour"))
        self.assertNotIn("en:rye", REVIEWED.ancestors("en:rye-flour"))
        self.assertEqual((DRAFTS.name_tr("en:tree-nut"), REVIEWED.name_tr("en:tree-nut")), ("sert kabuklu meyve", None))
        self.assertEqual((DRAFTS.match("e270").concept_id, REVIEWED.match("e270").concept_id), ("E270", ""))

    def test_a_link_waiting_for_review_still_blocks_a_positive_result(self):
        """Leaving the link out must not bring back "Çavdar unu, tuz. Glutensiz." → Engel bulunmadı (red line 3)."""
        for text in ("Çavdar unu, tuz. Glutensiz.", "Malt, tuz. Glutensiz.", "rye flour type 85, tuz. Glutensiz.",
                     "Şeker, tuz. Glutensiz. Çavdar unu içerebilir."):
            with self.subTest(text):
                self.assertEqual(outcome(text, "colyak", REVIEWED), "Doğrulanamadı")
        for name in ("çavdar unu", "malt", "rye flour type 85"):       # read, and held back only by the waiting link
            concept_id = REVIEWED.match(name).concept_id
            self.assertTrue(concept_id and REVIEWED.link_pending(concept_id), name)
        self.assertEqual(outcome("Şeker, tuz. Glutensiz.", "colyak", REVIEWED), "Engel bulunmadı")

    def test_an_approved_spelling_waits_for_its_team_concept(self):
        """"laktozsuz süt" approved, its concept not: a match without the concept's parents would hide the milk."""
        import pathlib, shutil, tempfile
        with tempfile.TemporaryDirectory() as folder:
            data = pathlib.Path(folder) / "data"
            shutil.copytree(config.data_dir(), data)

            def approve(name):
                path = data / "sozluk" / name
                with path.open(encoding="utf-8", newline="") as file:
                    rows = list(csv.DictReader(file))
                for row in rows:
                    if row["kavram_id"] == "ekip:laktozsuz-sut":
                        row.update(durum="etkin", onaylayan_1="A", onaylayan_2="B")
                with path.open("w", encoding="utf-8", newline="") as file:
                    writer = csv.DictWriter(file, fieldnames=list(rows[0]))
                    writer.writeheader()
                    writer.writerows(rows)

            approve("ekip_esanlamli.csv")
            self.assertEqual(Dictionary(data, include_drafts=False).match("laktozsuz süt").method, "unknown")
            approve("ekip_ad.csv")                                      # approving the name approves the team's concept
            dictionary = Dictionary(data, include_drafts=False)
            match = dictionary.match("laktozsuz süt")
            self.assertEqual((match.method, match.concept_id), ("exact", "ekip:laktozsuz-sut"))
            self.assertIn("en:dairy", dictionary.ancestors(match.concept_id))

    def test_every_team_concept_has_a_name_row_to_approve(self):
        with config.team_names_path().open(encoding="utf-8", newline="") as file:
            named = {row["kavram_id"] for row in csv.DictReader(file)}
        team = {c for c, row in DRAFTS.concepts.items() if row["kaynak"].startswith("ekip")}
        self.assertEqual(sorted(team - named), [])

    def test_a_row_counts_after_two_different_people(self):
        row = {"durum": "etkin", "onaylayan_1": "A", "onaylayan_2": "B"}
        self.assertTrue(is_reviewed(row))
        for change in ({"durum": "taslak"}, {"onaylayan_2": ""}, {"onaylayan_2": " a "}):
            self.assertFalse(is_reviewed({**row, **change}), change)


class TurkishNameTest(unittest.TestCase):
    def test_every_rule_target_has_a_turkish_name(self):
        targets = {part for row in RULES if row["kural_turu"] in ("varlik", "icerebilir")
                   for part in f"{row['hedef']}|{row['muaf']}".split("|") if part}
        self.assertEqual(sorted(c for c in targets if not DRAFTS.name_tr(c)), [])

    def test_an_english_name_is_never_given_as_turkish(self):
        self.assertIsNone(DRAFTS.name_tr("en:colby-cheese"))
        body = TestClient(create_app(rate_limit_per_minute=0)).post(
            "/v1/analyses", json={"ingredients_text": "colby cheese, tree nut", "conditions": ["colyak"]}).json()
        self.assertEqual([m["match"]["concept_name_tr"] for m in body["mentions"]], [None, "sert kabuklu meyve"])

    def test_the_team_name_replaces_a_wrong_import(self):
        self.assertEqual((DRAFTS.name_tr("en:oat"), DRAFTS.name_tr("en:dairy")), ("yulaf", "süt ürünü"))

    def test_names_belong_to_known_concepts_once(self):
        with config.team_names_path().open(encoding="utf-8", newline="") as file:
            rows = list(csv.DictReader(file))
        self.assertEqual(len(rows), len({row["kavram_id"] for row in rows}))
        self.assertEqual([row["kavram_id"] for row in rows if row["kavram_id"] not in DRAFTS.concepts], [])


if __name__ == "__main__":
    unittest.main()
