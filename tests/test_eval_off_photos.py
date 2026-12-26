"""The Open Food Facts photo draw (eval/kod/off_photos.py): fixed frame and seed give a fixed sample."""
import unittest

from eval.kod import off_photos as off


def row(code, *tags, text=""):
    return {"code": code, "categories_tags": [f"en:{t}" for t in tags], "ingredients_text": [{"lang": "tr", "text": text}]}


class DrawTest(unittest.TestCase):
    def test_categories(self):
        for expected, r in (("gofret", row("1", "biscuits", "chocolate-stuffed-wafers")), ("bisküvi/kek", row("1", "biscuits")),
                            ("glutensiz", row("1", "biscuits", text="Mısır unu. Glutensiz.")), ("un", row("1", "cereal-flours")),
                            ("süt ürünü", row("1", "cheeses")), (None, row("1", "plant-based-milk-alternatives", "milk-substitutes")),
                            (None, row("1", "waters"))):
            with self.subTest(expected):
                self.assertEqual(off.category(r), expected)

    def test_same_draw_whatever_the_row_order_and_no_used_product(self):
        rows = [row(f"{8690000000000 + i}", "biscuits") for i in range(50)]
        first = off.draw(rows, {"8690000000007"})["bisküvi/kek"]
        self.assertEqual(first, off.draw(rows[::-1], {"8690000000007"})["bisküvi/kek"])
        self.assertEqual((len(first), "8690000000007" in first, first == sorted(first)), (49, False, False))

    def test_only_the_turkish_ingredients_photo_counts(self):
        self.assertEqual(off.photo_url("8691381000486", {"ingredients_tr": {"rev": "43"}, "front_tr": {"rev": "1"}}),
                         "https://images.openfoodfacts.org/images/products/869/138/100/0486/ingredients_tr.43.full.jpg")
        self.assertIsNone(off.photo_url("8691381000486", {"ingredients_en": {"rev": "4"}, "1": {}}))
