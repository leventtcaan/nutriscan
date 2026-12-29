"""Ingredient lists from a shop's product pages: which product they belong to, and what the service says with them."""
import json
import unittest
from datetime import date

try:
    from nutriscan.products import db, store_pages
    from test_alternatives import ProductCase, app_client
    from test_products_find import URL, named
except ImportError:
    raise unittest.SkipTest("the products extra is not installed") from None


def page(name, ingredients="Buğday unu, şeker.", brand="ÖRNEK", code=8386, allergens="Gluten içerir. Eser miktarda susam içerebilir."):
    facts = ["Ürün Bilgisi", "Marka", brand, *(["Alerjen Uyarısı", allergens] if allergens else []),
             *(["İçindekiler", ingredients] if ingredients else []), "Menşei", "TÜRKİYE"]
    return {"url": f"https://shop.example/x-p-{code}", "title": f"{name} - Cepte Şok", "metin": "\n".join(["", name, "Kek", *facts, ""])}


class ReadPageTest(unittest.TestCase):
    def test_takes_the_list_the_brand_and_the_warnings_and_nothing_after_them(self):
        read = store_pages.read_page(page("Pöti Kakaolu 35 g"))
        self.assertEqual((read.name, read.brand, read.ingredients_text), ("Pöti Kakaolu 35 g", "ÖRNEK", "Buğday unu, şeker."))
        self.assertEqual(read.statements, ["Gluten içerir.", "Eser miktarda susam içerebilir."])
        self.assertEqual(read.own_barcode, "99000000008386")

    def test_a_page_without_a_list_is_left_out(self):
        self.assertIsNone(store_pages.read_page(page("Kakaolu Kek", ingredients=None)))
        self.assertIsNone(store_pages.read_page(page("Kakaolu Kek", ingredients="-")))


class StorePageTest(ProductCase):
    def load(self, *pages):
        with db.connect(self.dsn, autocommit=True) as connection:
            return store_pages.load(connection, [json.dumps(each) for each in pages], date(2026, 12, 28))

    def ask(self, **body):
        response = app_client(self, self.dsn).post(URL, json=body)
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()["products"]

    def test_the_front_finds_the_variety_in_the_hand_and_not_its_sister(self):
        self.store(named("8690000000017", "Pöti Meyveli 35 G", text="Buğday unu, üzüm."))
        self.assertEqual(self.load(page("Pöti Kakaolu 35 g", "Buğday unu, kakao.")), (1, 0))
        first = self.ask(front_text="ÖRNEK\nPöti\nKakaolu")[0]
        self.assertEqual((first["name"], first["ingredients_text"], first["from_photo"]), ("Pöti Kakaolu 35 g", "Buğday unu, kakao.", False))
        self.assertEqual((first["label"]["source"], first["label"]["url"], first["label"]["seen_on"]),
                         ("sok-market", "https://shop.example/x-p-8386", "2026-12-28"))
        self.assertIn("Eser miktarda susam içerebilir.", first["pack_statements"])

    def test_the_same_product_gets_the_list_under_its_barcode(self):
        self.store(named("8690000000017", "Örnek Pöti Kakaolu Kek", text=None), named("8690000000024", "Pöti Kakaolu Kek 200 G", text=None),
                   named("8690000000031", "Pöti Meyveli Kek", text=None))
        self.assertEqual(self.load(page("Pöti Kakaolu Kek 35 g")), (1, 1))
        texts = {code: self.ask(barcode=code)[0]["ingredients_text"] for code in ("8690000000017", "8690000000024", "8690000000031")}
        self.assertEqual(texts, {"8690000000017": "Buğday unu, şeker.", "8690000000024": None, "8690000000031": None})

    def test_a_recorded_list_is_not_replaced_and_a_second_load_replaces_the_first(self):
        self.store(named("8690000000017", "Pöti Kakaolu Kek", text="Pirinç unu."))
        self.load(page("Pöti Kakaolu Kek"), page("Eski Kek", code=7))
        self.assertEqual(self.ask(barcode="8690000000017")[0]["ingredients_text"], "Pirinç unu.")
        self.load(page("Pöti Kakaolu Kek"))
        self.assertEqual(self.ask(barcode="99000000000007"), [])


if __name__ == "__main__":
    unittest.main()
