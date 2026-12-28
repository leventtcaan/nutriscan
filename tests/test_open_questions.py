"""What would change a "Doğrulanamadı": computed by asking the engine again, never written by hand (rules/questions.py)."""
import unittest

from api_fixtures import client, reviewed_rows
from nutriscan import pipeline
from nutriscan.matching import Dictionary
from nutriscan.rules import load_rules, open_questions

DICTIONARY = Dictionary()
RULES = [{**row, "durum_satir": "etkin", "kontrol_eden_1": "Test A", "kontrol_eden_2": "Test B"}
         for row in load_rules(include_drafts=True)]


def ask(text, condition="colyak", rules=RULES):
    analysis = pipeline.analyze(text, {}, False, [condition], DICTIONARY, rules)
    raw = [mention.raw for mention, _ in [*analysis.matched, *analysis.may_matched]]
    return analysis.results[condition]["sonuc"], [
        {**question, **({"positions": [raw[p] for p in question["positions"]]} if "positions" in question else {})}
        for question in open_questions(DICTIONARY, analysis, condition, rules)]


class OpenQuestionsTest(unittest.TestCase):
    def test_a_missing_claim_is_the_only_thing_that_would_settle_a_label_that_was_read(self):
        self.assertEqual(ask("Mısır unu, tuz."), ("Doğrulanamadı", [
            {"kind": "claim", "text": "glutensiz", "outcome": "Engel bulunmadı", "also_unread": False}]))

    def test_an_unread_word_could_be_the_source_and_keeps_the_claim_from_being_enough(self):
        self.assertEqual(ask("Mısır unu, qxzvjwq, tuz."), ("Doğrulanamadı", [
            {"kind": "unread", "positions": ["qxzvjwq"], "outcome": "Uygun değil"},
            {"kind": "claim", "text": "glutensiz", "outcome": "Engel bulunmadı", "also_unread": True}]))

    def test_with_the_claim_printed_only_the_unread_word_is_left(self):
        self.assertEqual(ask("Mısır unu, qxzvjwq. Glutensiz."), ("Doğrulanamadı", [
            {"kind": "unread", "positions": ["qxzvjwq"], "outcome": "Uygun değil"}]))

    def test_an_unread_word_in_a_warning_could_only_be_a_warning(self):
        _, questions = ask("Mısır unu, tuz. Eser miktarda qxzvjwq içerebilir.")
        self.assertEqual(questions[0], {"kind": "unread", "positions": ["qxzvjwq"], "outcome": "Dikkat"})

    def test_no_claim_is_invented_for_a_condition_whose_rules_have_none(self):
        self.assertEqual(ask("Mısır unu, tuz.", "laktoz_intoleransi"), ("Doğrulanamadı", []))

    def test_a_settled_outcome_and_a_condition_without_rules_have_no_question(self):
        self.assertEqual(ask("Buğday unu, qxzvjwq."), ("Uygun değil", []))
        self.assertEqual(ask("Mısır unu, qxzvjwq.", rules=[]), ("Doğrulanamadı", []))

    def test_asking_never_changes_the_result(self):
        analysis = pipeline.analyze("Mısır unu, qxzvjwq.", {}, False, ["colyak"], DICTIONARY, RULES)
        before = repr(analysis)
        open_questions(DICTIONARY, analysis, "colyak", RULES)
        self.assertEqual(repr(analysis), before)


class ApiTest(unittest.TestCase):
    def test_the_response_names_the_mentions_and_uses_the_api_outcomes(self):
        c, path = client(reviewed_rows())
        self.addCleanup(path.unlink)
        body = c.post("/v1/analyses", json={"ingredients_text": "Mısır unu, qxzvjwq. Glutensiz.", "conditions": ["colyak", "hipertansiyon"]}).json()
        coeliac, salt = body["results"]
        self.assertEqual(coeliac["open_questions"], [
            {"kind": "unread", "mention_ids": ["m2"], "outcome": "NOT_SUITABLE"}])
        self.assertEqual(salt["open_questions"], [])


if __name__ == "__main__":
    unittest.main()
