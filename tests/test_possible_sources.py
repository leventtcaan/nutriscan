"""What a concept can come from: read by the app before it says "listede yok", never by a rule."""
import unittest
from pathlib import Path

from nutriscan.api.convert import mentions_to_api
from nutriscan.explain.words import SOURCES
from nutriscan.matching import Dictionary
from nutriscan.pipeline import analyze
from nutriscan.rules import load_rules

SERVICE = Path(__file__).parents[1] / "service" / "nutriscan"


class PossibleSourcesTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dictionary = Dictionary()
        cls.rules = load_rules(include_drafts=True)

    def matches(self, text):
        analysis = analyze(text, {}, False, ["laktoz_intoleransi"], self.dictionary, self.rules, include_drafts=True)
        return analysis, {row["raw"]: row["match"] for row in mentions_to_api(analysis, self.dictionary)[0]}

    def test_a_dairy_product_no_rule_names_carries_its_source(self):
        analysis, matches = self.matches("mısır, skyr")
        self.assertEqual(analysis.results["laktoz_intoleransi"]["sonuc"], "Doğrulanamadı")
        self.assertIn("milk", matches["skyr"]["possible_sources"])
        self.assertEqual(matches["mısır"]["possible_sources"], [])

    def test_a_name_that_hides_its_kind_keeps_the_doubt(self):
        for word, source in (("jelatin", "fish"), ("nişasta", "gluten"), ("modifiye nişasta", "gluten")):
            with self.subTest(word):
                self.assertIn(source, self.matches(f"mısır, {word}")[1][word]["possible_sources"])

    def test_an_unknown_word_has_no_answer_rather_than_an_empty_one(self):
        self.assertNotIn("possible_sources", self.matches("mısır, xqzt")[1]["xqzt"])

    def test_the_table_uses_known_codes_and_concepts_only(self):
        for concept, sources in self.dictionary.possible_sources.items():
            self.assertIn(concept, self.dictionary.concepts)
            self.assertLessEqual(set(sources), SOURCES)

    def test_no_rule_reads_it(self):
        for path in (SERVICE / "rules").glob("*.py"):
            self.assertNotIn("possible_sources", path.read_text(encoding="utf-8"), path.name)
        self.assertNotIn("possible_sources", (SERVICE / "pipeline.py").read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
