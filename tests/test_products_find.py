"""POST /v1/products (Ö-23): naming a product from its barcode or the front of its package."""
import unittest
from datetime import date

from test_api_contract import response_schema, validator

try:
    from nutriscan.products import find
    from test_alternatives import ProductCase, app_client
    from test_products_store import row
except ImportError:
    raise unittest.SkipTest("the products extra is not installed") from None

URL = "/v1/products"


def named(code, name, brand="Örnek", text="Şeker."):
    return row(code, text, brands=brand, product_name=[{"lang": "tr", "text": name}])


class IdentifyTest(ProductCase):
    def ask(self, **body):
        response = app_client(self, self.dsn).post(URL, json=body)
        self.assertEqual(response.status_code, 200, response.text)
        errors = list(validator(response_schema(URL, "post", "200")).iter_errors(response.json()))
        self.assertEqual([e.message for e in errors], [])
        return response.json()

    def codes(self, **body):
        return [p["barcode"] for p in self.ask(**body)["products"]]

    def test_a_barcode_names_the_product_and_says_when_and_where_it_was_recorded(self):
        self.store(named("8690000000017", "Kakaolu Gofret", text="Buğday unu, şeker."))
        answer = self.ask(barcode="8690000000017")
        [product] = answer["products"]
        self.assertEqual((product["name"], product["brand"], product["ingredients_text"]), ("Kakaolu Gofret", "Örnek", "Buğday unu, şeker."))
        self.assertEqual(product["label"]["seen_on"], "2023-11-09")
        self.assertIn("Open Food Facts", answer["attribution"]["text_tr"])
        self.assertNotIn("results", product, "a recorded label is never a result")

    def test_a_product_without_ingredients_says_the_foods_its_name_names(self):
        names = {"Yağsız Taze Örgü Peyniri": "peynir", "Yarım Yağlı UHT İçme Sütü": "süt", "Pirinç Sütü": "pirinç", "Ton Balığı": "ton balığı", "Fındıklı Gofret": "gofret, fındık",
                 "Hindistan Cevizli Bar": None, "Portakal Kremalı Gofret": "gofret", "Laktozsuz Süt": None, "Badem Sütü": "badem sütü",
                 "Süt Aromalı Şeker": None, "Lezzet Topları": None}
        self.store(*(named(f"869000000{i:04d}", name, text=None) for i, name in enumerate(names)))
        for i, (name, foods) in enumerate(names.items()):
            [product] = self.ask(barcode=f"869000000{i:04d}")["products"]
            self.assertIsNone(product["ingredients_text"])
            self.assertEqual(product["name_foods"], foods, name)

    def test_recorded_ingredients_are_not_mixed_with_the_name(self):
        self.store(named("8690000000017", "Lor Peyniri", text="Tuz."))
        self.assertIsNone(self.ask(barcode="8690000000017")["products"][0]["name_foods"])

    def test_an_unknown_barcode_is_an_empty_list(self):
        self.assertEqual(self.codes(barcode="8690000000017"), [])

    def test_the_leading_zero_of_a_twelve_digit_code_does_not_matter(self):
        self.store(named("0076223000264", "Sütlü Çikolata"))
        for code in ("0076223000264", "076223000264"):
            self.assertEqual(self.codes(barcode=code), ["0076223000264"])

    def test_the_front_is_recognised_among_slogans_and_with_a_misread_letter(self):
        self.store(named("8690000000017", "Kakaolu Gofret", "Deneme"), named("8690000000024", "Tuzlu Kraker", "Deneme"))
        self.assertEqual(self.codes(front_text="YENİ!\nDENEME\nKakaolu Gofnet\n%20 daha fazla 40 g"), ["8690000000017"])

    def test_a_front_that_names_no_product_finds_none(self):
        self.store(named("8690000000017", "Kakaolu Gofret", "Deneme"), named("8690000000024", "Süt", "Başka"))
        for front in ("Kakaolu", "Deneme", "süt süt süt", "12345"):
            self.assertEqual(self.codes(front_text=front), [], front)

    def test_the_same_name_twice_is_offered_once_with_its_ingredients(self):
        self.store(named("8690000000017", "Kakaolu Gofret", text=None), named("8690000000024", "Kakaolu Gofret"))
        self.assertEqual(self.codes(front_text="Örnek kakaolu gofret"), ["8690000000024"])

    def test_exactly_one_question_is_allowed_and_nothing_about_the_person(self):
        client = app_client(self, self.dsn)
        for body in ({}, {"barcode": "8690000000017", "front_text": "gofret"}, {"barcode": "12a"}, {"front_text": "x" * 2001},
                     {"barcode": "8690000000017", "conditions": ["colyak"]}):
            self.assertEqual(client.post(URL, json=body).status_code, 422, body)

    def test_a_plain_food_name_is_not_a_product(self):
        foods = [named(f"869000000{i:04d}", "Tam yağlı süt", brand=None, text="Tam yağlı süt, şeker.") for i in range(3)]
        self.store(*foods)
        self.assertEqual(self.codes(front_text="Tam yağlı süt tozu, şeker"), [])


class WithoutDatabaseTest(unittest.TestCase):
    def test_it_says_unavailable_and_the_rest_keeps_working(self):
        client = app_client(self)
        self.assertEqual(client.post(URL, json={"barcode": "8690000000017"}).status_code, 503)
        self.assertEqual(client.get("/v1/conditions").status_code, 200)


class IndexTest(unittest.TestCase):
    def test_new_products_show_up_without_a_restart(self):
        rows, now = [], [0.0]
        finder = find.ProductFinder(lambda sql, _=(): [dict(r) for r in rows if "source" in r or sql == find.NAMES], clock=lambda: now[0])
        self.assertEqual(finder.by_front("kakaolu gofret"), [])
        rows.append({"barcode": "8690000000017", "name": "Kakaolu Gofret", "brand": None, "seen_on": date(2024, 1, 1), "ingredients_text": None})
        self.assertEqual(finder._names[1].search("kakaolu gofret"), [])
        self.assertEqual(find.NameIndex(rows).search("kakaolu gofret"), ["8690000000017"])


if __name__ == "__main__":
    unittest.main()
