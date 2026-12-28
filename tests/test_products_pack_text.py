"""What the words read from a photo of the package add to a recorded product (Ö-23)."""
import unittest

from nutriscan.products.pack_text import clean_list, read_pack


class PackTextTest(unittest.TestCase):
    def test_the_list_runs_from_its_heading_to_what_follows_it(self):
        for heading in ("İçindekiler:", "ICINDEKILER", "İçindekiler / Ingredients :", "Içindekller:"):
            with self.subTest(heading=heading):
                pack = read_pack([f"KAKAOLU GOFRET\n{heading} Buğday unu, şeker,\nkakao tozu.\nEnerji ve besin öğeleri 100 g\nTuz 0,3 g"])
                self.assertEqual(pack.ingredients_text, "Buğday unu, şeker,\nkakao tozu.")

    def test_the_other_language_and_storage_advice_are_left_out(self):
        pack = read_pack(["İçindekiler: Süt, tuz. Serin ve kuru yerde saklayınız.\nIngredients: Milk, salt."])
        self.assertEqual(pack.ingredients_text, "Süt, tuz.")

    def test_the_fullest_of_several_photos_is_used(self):
        self.assertEqual(read_pack(["İçindekiler: Süt", "İçindekiler: Süt, tuz, maya."]).ingredients_text, "Süt, tuz, maya.")

    def test_no_heading_or_no_words_is_no_list(self):
        for text in ("KAKAOLU GOFRET 40 g", "İçindekiler: 12 % 4", ""):
            self.assertIsNone(read_pack([text]).ingredients_text, text)
        self.assertIsNone(read_pack([]).ingredients_text)

    def test_allergen_statements_are_found_anywhere_on_the_package(self):
        pack = read_pack(["GOFRET\nEser miktarda süt ve\nyumurta içerebilir.\nAfiyet olsun."])
        self.assertEqual(pack.statements, ("Eser miktarda süt ve yumurta içerebilir.",))
        self.assertEqual(read_pack(["Alerjen Uyarısı: Gluten içerir."]).statements, ("Alerjen Uyarısı: Gluten içerir.",))

    def test_a_skimmed_milk_is_still_a_milk(self):
        self.assertEqual(read_pack(["Yağsız süt tozu içerir."]).statements, ("Yağsız süt tozu içerir.",))

    def test_a_sentence_of_the_list_starts_after_the_heading(self):
        self.assertEqual(read_pack(["GOFRET İçindekiler: Aroma (süt içerir), tuz."]).statements, ("Aroma (süt içerir), tuz.",))

    def test_a_pasted_package_is_cut_down_to_its_list(self):
        for text, shown in (
            ("Şeker, süt tozu.", "Şeker, süt tozu."),
            ("Şeker, tuz. Serin ve kuru yerde saklayınız.", "Şeker, tuz."),
            ("SÜTLÜ ÇİKOLATA İçindekiler: Şeker, süt tozu, kakao yağı. EN Milk Chocolate Ingredients: Sugar, milk", "Şeker, süt tozu, kakao yağı."),
            ("Drops for cakes. Ingredients: sugar, cocoa mass, soy lecithin. Tel: 0212", "sugar, cocoa mass, soy lecithin."),
            ("Сок от портокал (2%)", "Сок от портокал (2%)"),
        ):
            self.assertEqual(clean_list(text), shown)

    def test_a_promise_or_a_slogan_is_no_allergen_statement(self):
        for text in ("Gluten içermez.", "Domuz yağı ve katkıları içermez.", "Süt içermez, vegan ürün içerir.", "Glutensiz."):
            self.assertEqual(read_pack([text]).statements, (), text)


if __name__ == "__main__":
    unittest.main()
