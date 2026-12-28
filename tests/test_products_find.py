"""POST /v1/products (Ö-23): naming a product from its barcode or the front of its package."""
import unittest
from datetime import date
from unittest import mock

from test_api_contract import response_schema, validator

try:
    from nutriscan.products import alternatives, db, find, store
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

    def photographed(self, code, *texts, front=None):
        with db.connect(self.dsn, autocommit=True) as connection:
            store.load_photos(connection, [(code, list(texts), front)])

    def test_a_list_read_from_the_photos_answers_for_a_product_without_one(self):
        self.store(named("8690000000017", "Lor Peyniri", text=None))
        self.photographed("8690000000017", "LOR", "İçindekiler: Peynir altı suyu, tuz. Eser miktarda yumurta içerebilir.")
        [product] = self.ask(barcode="8690000000017")["products"]
        self.assertEqual(product["ingredients_text"], "Peynir altı suyu, tuz. Eser miktarda yumurta içerebilir.")
        self.assertTrue(product["from_photo"])
        self.assertEqual(product["name_foods"], "peynir", "a machine can miss a line of the list")

    def test_a_typed_list_stays_and_the_warning_it_leaves_out_is_added(self):
        self.store(named("8690000000017", "Kakaolu Gofret", text="Buğday unu, şeker."))
        self.photographed("8690000000017", "İçindekiler: Bugday unv.\nEser miktarda fındık içerebilir.")
        [product] = self.ask(barcode="8690000000017")["products"]
        self.assertEqual((product["ingredients_text"], product["from_photo"]), ("Buğday unu, şeker.", False))
        self.assertEqual(product["pack_statements"], ["Eser miktarda fındık içerebilir."])

    def test_a_slogan_that_names_nothing_we_know_is_not_kept(self):
        self.store(named("8690000000017", "Kakaolu Gofret"))
        self.photographed("8690000000017", "Bu paket 8 porsiyon içerir.\nEser miktarda süt içerebilir.")
        self.assertEqual(self.ask(barcode="8690000000017")["products"][0]["pack_statements"], ["Eser miktarda süt içerebilir."])

    def test_the_names_can_be_read_before_the_first_question(self):
        self.store(named("8690000000017", "Kakaolu Gofret"))
        catalog = alternatives.ProductCatalog(self.dsn)
        catalog.warm()
        with mock.patch.object(find, "NameIndex", side_effect=AssertionError("read again")):
            self.assertEqual([p.name for p in catalog.identify(front_text="Örnek kakaolu gofret")], ["Kakaolu Gofret"])
        alternatives.ProductCatalog("host=127.0.0.1 port=1 dbname=x").warm()

    def test_of_two_equal_names_the_one_with_a_picture_comes_first(self):
        self.store(named("8690000000017", "Kakaolu Gofret", "Deneme"), named("8690000000024", "Kakaolu Gofret", "Başka"))
        self.photographed("8690000000017", "x", front=b"jpeg")
        self.assertEqual(self.codes(front_text="Kakaolu gofret")[0], "8690000000017")

    def test_the_small_front_picture_comes_inside_the_answer(self):
        self.store(named("8690000000017", "Kakaolu Gofret"), named("8690000000024", "Tuzlu Kraker"))
        self.photographed("8690000000017", front=b"\xff\xd8picture")
        self.assertEqual(self.ask(barcode="8690000000017")["products"][0]["photo"], "data:image/jpeg;base64,/9hwaWN0dXJl")
        self.assertIsNone(self.ask(barcode="8690000000024")["products"][0]["photo"])

    def test_the_recorded_nutrition_says_its_unit(self):
        self.store(named("8690000000017", "Kakaolu Gofret"), row("8690000000024", product_quantity_unit="ml"), row("8690000000031", nutriments=[]))
        values = [self.ask(barcode=code)["products"][0]["nutrition"] for code in ("8690000000017", "8690000000024", "8690000000031")]
        self.assertEqual(values, [{"basis": "per_100g", "sugars_g": 20.0, "salt_g": 0.3}, {"basis": "per_100ml", "sugars_g": 20.0, "salt_g": 0.3}, None])

    def test_a_second_run_replaces_what_the_photos_said(self):
        self.store(named("8690000000017", "Gofret", text=None))
        self.photographed("8690000000017", "İçindekiler: Süt.")
        self.photographed("8690000000017", "İçindekiler: Süt, tuz.")
        self.photographed("8690000000099", "İçindekiler: Süt.")
        self.assertEqual(self.ask(barcode="8690000000017")["products"][0]["ingredients_text"], "Süt, tuz.")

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

    def test_the_size_and_the_ending_of_a_word_do_not_hide_a_product(self):
        self.store(named("8690000000017", "Tavuk Çeşni 60 Gr", "Nestlé"), named("8690000000024", "Tuzlu Kraker 60 Gr", "Deneme"))
        self.assertEqual(self.codes(front_text="NESTLE\nTAVUK ÇEŞNİSİ\n60 gr"), ["8690000000017"])

    def test_the_product_whose_whole_name_is_printed_comes_first(self):
        self.store(named("8690000000017", "Kakaolu Gofret Fındıklı Bol Sütlü", "Deneme"), named("8690000000024", "Kakaolu Gofret", "Deneme"))
        self.assertEqual(self.codes(front_text="Deneme\nKakaolu gofret")[0], "8690000000024")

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
        rows.append({"barcode": "8690000000017", "name": "Kakaolu Gofret", "brand": None, "seen_on": date(2024, 1, 1), "ingredients_text": None,
                     "pictured": False})
        self.assertEqual(finder._names[1].search("kakaolu gofret"), [])
        self.assertEqual(find.NameIndex(rows).search("kakaolu gofret"), ["8690000000017"])


if __name__ == "__main__":
    unittest.main()
