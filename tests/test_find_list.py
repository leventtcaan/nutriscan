"""The ingredients of a product known by its name alone are looked up on the web (Ö-30). Copied from a page, never remembered."""
import json
import unittest
from unittest import mock

from api_fixtures import DICTIONARY, conditions_file, reviewed_rows
from fastapi.testclient import TestClient
from nutriscan.api import create_app
from nutriscan.api.settings import load
from nutriscan.explain.lists import ListFinder, ListUnavailable, finder_from_env
from test_api_contract import response_schema, validator
from test_api_settings import SERVER

URL = "/v1/lists"
PAGE = {"title": "Deneme Sütlü Gofret 36 g", "url": "https://www.ornek.com/deneme-sutlu-gofret#1",
        "summary": "Çıtır gofret.\nİçindekiler: Şeker, buğday unu, süt tozu (%5), tuz.\nEser miktarda fındık içerebilir."}
ANSWER = {"result": 0, "ingredients_text": "Şeker, buğday unu, süt tozu (%5), tuz.", "statements": ["Eser miktarda fındık içerebilir."]}


def finder(pages=(PAGE,), **over):
    return ListFinder(mock.Mock(return_value=list(pages)), mock.Mock(return_value=json.dumps({**ANSWER, **over}, ensure_ascii=False)))


class FinderTest(unittest.TestCase):
    def test_copies_the_list_and_says_where_it_stands(self):
        found = finder().find("Sütlü Gofret", "Deneme")
        self.assertEqual((found.ingredients_text, found.statements), (ANSWER["ingredients_text"], ("Eser miktarda fındık içerebilir.",)))
        self.assertEqual((found.source, found.url), ("web-arama", "https://www.ornek.com/deneme-sutlu-gofret"))

    def test_a_list_that_does_not_stand_on_the_page_is_not_believed(self):
        """Red line 5: what the model remembers or completes is dropped as a whole."""
        for text in ("Şeker, buğday unu, süt tozu (%5), tuz, soya lesitini.", "Şeker, süt tozu", "", None, ["Şeker"], "12"):
            with self.subTest(text):
                self.assertIsNone(finder(ingredients_text=text).find("Sütlü Gofret", "Deneme"))

    def test_a_statement_that_does_not_stand_there_is_left_out(self):
        self.assertEqual(finder(statements=["Yer fıstığı içerir.", 5]).find("Sütlü Gofret", "Deneme").statements, ())

    def test_another_brand_is_another_product(self):
        self.assertIsNone(finder().find("Sütlü Gofret", "Bambaşka"))
        self.assertIsNotNone(finder().find("Sütlü Gofret", None))

    def test_another_product_of_the_brand_is_refused(self):
        self.assertIsNone(finder().find("Domates Salçası", "Deneme"))
        self.assertIsNotNone(finder().find("Sütlü Gofret 40 g", "Deneme"))

    def test_a_promise_must_be_on_both_sides(self):
        self.assertIsNone(finder().find("Glutensiz Sütlü Gofret", "Deneme"))
        self.assertIsNone(finder([{**PAGE, "title": "Deneme Glutensiz Sütlü Gofret"}]).find("Sütlü Gofret", "Deneme"))

    def test_no_such_product(self):
        for result in (None, 1, -1, "0", True):
            with self.subTest(result):
                self.assertIsNone(finder(result=result).find("Sütlü Gofret", "Deneme"))

    def test_shops_that_forbid_it_are_neither_asked_for_nor_read(self):
        one = finder([{**PAGE, "url": url} for url in ("https://www.migros.com.tr/x", "https://www.macrocenter.com.tr/x", "http://ornek.com/x", "nonsense")])
        self.assertIsNone(one.find("Sütlü Gofret", "Deneme"))
        self.assertIn("-site:migros.com.tr", one.search.call_args.args[0])
        one.ask.assert_not_called()

    def test_only_the_name_and_the_brand_are_sent(self):
        one = finder()
        one.find("Sütlü Gofret", "Deneme")
        self.assertTrue(one.search.call_args.args[0].startswith("Deneme Sütlü Gofret içindekiler"))
        self.assertEqual(json.loads(one.ask.call_args.args[1])["product"], "Deneme Sütlü Gofret")

    def test_water_needs_no_search(self):
        """A food that is one ingredient with that name carries no list (Gıda Etiketleme Yönetmeliği md. 22)."""
        for name, brand, text in (("Erikli Su 0,5 L", "Erikli", "su"), ("Doğal Kaynak Suyu", "Sarnıç", "doğal kaynak suyu"),
                                  ("Su 12'li 12*330 ml", "ERİKLİ", "su"), ("Abant Su Pet Şişe 1.5 L", "ABANT SU", "su")):
            with self.subTest(name):
                one = finder()
                found = one.find(name, brand)
                self.assertEqual((found.ingredients_text, found.source), (text, "tgk-etiketleme-2017"))
                one.search.assert_not_called()

    def test_what_only_sounds_like_water_is_searched(self):
        for name in ("Limonlu Su", "Peynirli Su Böreği", "Vitaminli Su", "Maden Suyu", "Hindistan Cevizi Suyu", "Sarnıç Su", "Nar Suyu"):
            with self.subTest(name):
                one = finder()
                one.find(name, None)
                one.search.assert_called_once()

    def test_an_error_says_nothing_of_what_was_asked(self):
        for one in (ListFinder(mock.Mock(side_effect=OSError("secret")), mock.Mock()),
                    ListFinder(mock.Mock(return_value=[PAGE]), mock.Mock(return_value="Tabii! secret"))):
            with self.assertLogs("nutriscan.api", "WARNING") as logs, self.assertRaises(ListUnavailable):
                one.find("Sütlü Gofret", "Deneme")
            self.assertNotIn("secret", str(logs.output))

    def test_stops_at_the_daily_limit(self):
        one = ListFinder(mock.Mock(return_value=[]), mock.Mock(), per_day=1)
        self.assertIsNone(one.find("Gofret", None))
        with self.assertRaises(ListUnavailable):
            one.find("Gofret", None)

    def test_off_without_a_key_and_never_without_a_model(self):
        with mock.patch.dict("os.environ", clear=True):
            self.assertIsNone(finder_from_env())
        with mock.patch.dict("os.environ", {"NUTRISCAN_LISTS_API_KEY": "k"}, clear=True), self.assertRaises(RuntimeError):
            finder_from_env()

    def test_a_server_knows_the_settings(self):
        self.assertTrue(load({**SERVER, "NUTRISCAN_LISTS_API_KEY": "k", "NUTRISCAN_LISTS_MODEL": "m", "NUTRISCAN_LISTS_PER_DAY": "5"}).is_server)


class EndpointTest(unittest.TestCase):
    def ask(self, list_finder=None, status=200, **body):
        path = conditions_file()
        self.addCleanup(path.unlink)
        client = TestClient(create_app(rules=reviewed_rows(), conditions_path=path, dictionary=DICTIONARY, list_finder=list_finder))
        response = client.post(URL, json={"name": "Sütlü Gofret", "brand": "Deneme", **body})
        self.assertEqual(response.status_code, status, response.text)
        errors = list(validator(response_schema(URL, "post", str(status))).iter_errors(response.json()))
        self.assertEqual([e.message for e in errors], [])
        return response.json()

    def test_answers_with_the_product_and_no_result(self):
        product = self.ask(finder())["product"]
        self.assertEqual((product["barcode"], product["ingredients_text"], product["from_photo"]), (None, ANSWER["ingredients_text"], False))
        self.assertEqual(product["label"]["source"], "web-arama")
        self.assertEqual(product["pack_statements"], ANSWER["statements"])
        self.assertIn("süt", product["name_foods"], "a page can leave out what the name says")
        self.assertNotIn("results", product)

    def test_nothing_found(self):
        self.assertIsNone(self.ask(finder([]))["product"])

    def test_is_off_without_a_finder(self):
        with mock.patch.dict("os.environ", {"NUTRISCAN_LISTS_API_KEY": ""}):
            self.ask(None, 503)

    def test_refuses_anything_about_a_person(self):
        for body in ({"conditions": ["colyak"]}, {"person": "Ayşe"}, {"name": ""}, {"name": "a" * 121}, {"name": "12"}, {"barcode": "8690000000017"}):
            with self.subTest(body):
                self.ask(finder(), 422, **body)


if __name__ == "__main__":
    unittest.main()
