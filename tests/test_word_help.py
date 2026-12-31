"""What an unread word means, told by a language model. It sees the words only, and it never touches a result."""
import json
import os
import unittest
from unittest import mock

from api_fixtures import client, reviewed_rows
from fastapi.testclient import TestClient
from nutriscan.api import create_app
from nutriscan.api.settings import SettingsError, load
from nutriscan.explain.words import WordHelper, WordHelpUnavailable, helper_from_env
from test_api_contract import ContractTest, response_schema, validator
from test_api_settings import SERVER, environment


def answer(**row):
    return json.dumps({"words": [{"word": "Weizenmehl", "known": True, "language": "Almanca", "turkish": "buğday unu",
                                  "what": "Buğday tanesinin öğütülmüş hâli.", **row}]}, ensure_ascii=False)


def helper(text):
    return WordHelper(mock.Mock(return_value=text))


class GuardTest(unittest.TestCase):
    def one(self, text, word="Weizenmehl"):
        [row] = helper(text).explain([word])
        return row

    def test_a_known_word(self):
        self.assertEqual(self.one(answer()), {"word": "Weizenmehl", "known": True, "language_tr": "Almanca",
                                              "name_tr": "buğday unu", "what_tr": "Buğday tanesinin öğütülmüş hâli."})

    def test_a_health_or_suitability_claim_is_never_passed_on(self):
        for what in ("Çölyak için uygundur.", "Güvenli bir undur.", "Gluten içermez.", "Alerjenlerden biridir.",
                     "Sağlıklı bir un.", "Glutensiz un.", "Doktorunuza danışın.", "100 gramında 12 gram protein var."):
            with self.subTest(what):
                self.assertEqual(self.one(answer(what=what))["what_tr"], "")
        self.assertFalse(self.one(answer(turkish="glutensiz un"))["known"])

    def test_it_names_what_a_word_can_come_from(self):
        row = self.one(answer(kind="ingredient", sources=["gluten"]))
        self.assertEqual((row["kind"], row["sources"]), ("ingredient", ["gluten"]))
        self.assertEqual(self.one(answer(kind="ingredient", sources=[]))["sources"], [])

    def test_sources_it_cannot_trust_are_left_out_so_nobody_reads_them_as_none(self):
        for sources in (None, "gluten", ["gluten", "uranium"], [7], {"gluten": True}):
            with self.subTest(str(sources)):
                self.assertNotIn("sources", self.one(answer(kind="ingredient", sources=sources)))
        self.assertNotIn("sources", self.one(answer(sources=["gluten"], known=False)))
        self.assertNotIn("kind", self.one(answer(kind="poison")))

    def test_a_line_that_is_no_ingredient_needs_no_translation(self):
        self.assertEqual(self.one(answer(kind="other", sources=[], turkish="", what="", language=""), "Weizenmehl"),
                         {"word": "Weizenmehl", "known": True, "language_tr": "", "name_tr": "", "what_tr": "", "kind": "other", "sources": []})

    def test_nothing_of_a_label_is_kept_for_the_next_request(self):
        ask = mock.Mock(return_value=answer())
        words = WordHelper(ask)
        words.explain(["Weizenmehl"])
        words.explain(["Weizenmehl"])
        self.assertEqual(ask.call_count, 2)
        self.assertNotIn("Weizenmehl", repr(vars(words)))

    def test_an_answer_of_the_wrong_shape_is_not_known(self):
        for text in (answer(word="Zucker"), answer(turkish=7), answer(turkish=""), answer(turkish="a" * 200),
                     answer(turkish="bkz. https://x.test"), answer(known="evet"), '{"words": 3}'):
            with self.subTest(text[:60]):
                self.assertEqual(self.one(text), {"word": "Weizenmehl", "known": False})

    def test_an_unreadable_answer_is_an_error(self):
        with self.assertRaises(WordHelpUnavailable):
            helper("Tabii! İşte cevap").explain(["Weizenmehl"])

    def test_every_word_gets_a_row_in_the_order_asked(self):
        rows = helper(answer()).explain(["Zucker", "Weizenmehl"])
        self.assertEqual([(row["word"], row["known"]) for row in rows], [("Zucker", False), ("Weizenmehl", True)])

    def test_stops_at_the_daily_limit(self):
        ask = mock.Mock(return_value=answer())
        words = WordHelper(ask, per_day=1)
        words.explain(["Weizenmehl"])
        with self.assertLogs("nutriscan.api", "WARNING"), self.assertRaises(WordHelpUnavailable):
            words.explain(["Weizenmehl"])
        ask.assert_called_once()

    def test_only_the_words_are_sent(self):
        ask = mock.Mock(return_value=answer())
        WordHelper(ask).explain(["Weizenmehl"])
        [(system, user)] = [call.args for call in ask.call_args_list]
        self.assertEqual(json.loads(user), ["Weizenmehl"])
        self.assertNotIn("Weizenmehl", system)


class ApiTest(unittest.TestCase):
    def app(self, words=None):
        c, path = client(reviewed_rows())
        path.unlink()
        return TestClient(create_app(rate_limit_per_minute=0, word_helper=words))

    def test_the_answer_matches_the_contract(self):
        response = self.app(helper(answer(kind="ingredient", sources=["gluten"]))).post("/v1/words", json={"words": ["Weizenmehl", "xqz"]})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(list(validator(response_schema("/v1/words", "post", "200")).iter_errors(response.json())), [])

    def test_switched_off_or_failing_is_503_and_the_analysis_still_works(self):
        for words in (None, WordHelper(mock.Mock(side_effect=OSError))):
            app = self.app(words)
            response = app.post("/v1/words", json={"words": ["Weizenmehl"]})
            self.assertEqual(response.status_code, 503)
            self.assertNotIn("Weizenmehl", response.text)
            self.assertEqual(app.post("/v1/analyses", json={"ingredients_text": "su", "conditions": ["colyak"]}).status_code, 200)

    def test_only_words_are_accepted(self):
        app = self.app(helper(answer()))
        for body in ({"words": []}, {"words": ["a" * 61]}, {"words": ["a"] * 9}, {"words": [""]}, {"words": ["12 %"]},
                     {"words": ["un"], "conditions": ["colyak"]}):
            with self.subTest(str(body)[:50]):
                self.assertEqual(app.post("/v1/words", json=body).status_code, 422)


class SettingsTest(unittest.TestCase):
    def test_off_without_a_key(self):
        with environment():
            self.assertIsNone(helper_from_env())

    def test_a_key_without_a_model_stops_the_start(self):
        with environment(NUTRISCAN_WORDS_API_KEY="test-key"), self.assertRaises(RuntimeError) as caught:
            helper_from_env()
        self.assertNotIn("test-key", str(caught.exception))

    def test_a_server_accepts_the_settings(self):
        load({**SERVER, "NUTRISCAN_WORDS_API_KEY": "x", "NUTRISCAN_WORDS_MODEL": "m"})


del ContractTest        # imported for its helpers only
if __name__ == "__main__":
    unittest.main()
