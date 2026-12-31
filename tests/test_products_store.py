"""Product store: schema constraints, migrations, loading and reading (Ö-16)."""
import os
import unittest
from datetime import date

from pg_cluster import fresh_database, psycopg

if psycopg is None:
    raise unittest.SkipTest("the products extra is not installed")

from psycopg import errors

from api_fixtures import DICTIONARY
from nutriscan.products import db, store
from nutriscan.products.off_record import from_off

DAY = 86_400
T0 = 1_700_000_000


def row(code="8690000000017", text="Buğday unu, şeker, tuz.", modified=T0, **over):
    """A raw row in the shape of the Open Food Facts Parquet export; the product is invented."""
    return {"code": code, "lang": "tr", "brands": "Örnek", "categories_tags": ["en:snacks", "en:biscuits"],
            "product_name": [{"lang": "main", "text": "Deneme bisküvi"}],
            "ingredients_text": [{"lang": "tr", "text": text}] if text else [],
            "nutriments": [{"name": "sugars", "100g": 20.0}, {"name": "salt", "100g": 0.30000001192092896}],
            "product_quantity_unit": "g", "created_t": T0 - 10 * DAY, "last_image_t": T0 - 5 * DAY,
            "last_modified_t": modified, "countries_tags": ["en:turkey"], "allergens_tags": [], "traces_tags": [], **over}


class RecordTest(unittest.TestCase):
    def test_reads_the_fields_we_keep(self):
        record = from_off(row())
        self.assertEqual((record.barcode, record.name, record.brand), ("8690000000017", "Deneme bisküvi", "Örnek"))
        self.assertEqual(record.categories, ("en:biscuits", "en:snacks"))
        self.assertEqual((record.nutrition["sugars_g"], record.nutrition["salt_g"], record.package_unit), (20.0, 0.3, "g"))
        self.assertIsNone(record.nutrition["protein_g"], "an absent value stays unknown, it is not 0")
        self.assertEqual(record.seen_on, date(2023, 11, 9), "the day of the last package photo, not of the last edit")

    def test_turkish_text_wins_and_the_language_of_other_text_is_kept(self):
        both = [{"lang": "main", "text": "Wheat flour"}, {"lang": "tr", "text": "Buğday unu"}]
        self.assertEqual(from_off(row(ingredients_text=both)).ingredients_text, "Buğday unu")
        record = from_off(row(ingredients_text=both[:1], lang="en"))
        self.assertEqual((record.ingredients_text, record.ingredients_lang), ("Wheat flour", "en"))

    def test_a_brand_or_name_typed_as_ingredients_is_missing_text(self):
        named = [{"lang": "main", "text": "Çilekli Probiyotik Yoğurt"}]
        for text in ("Eker", "EKER.", "Çilekli probiyotik yoğurt", "Eker Çilekli Probiyotik Yoğurt"):
            with self.subTest(text=text):
                self.assertIsNone(from_off(row(text=text, brands="Süt AŞ, Eker", product_name=named)).ingredients_text)
        self.assertIsNotNone(from_off(row(text="Yoğurt, çilek", brands="Eker", product_name=named)).ingredients_text)

    def test_line_ends_are_kept(self):
        self.assertEqual(from_off(row(text="Buğday unu\nşeker")).ingredients_text, "Buğday unu\nşeker")

    def test_source_markup_is_not_label_text(self):
        for text in ("_Buğday_ unu, &lt;b&gt;süt&lt;/b&gt; tozu", '*Buğday* unu, <span class="allergen">süt</span> tozu'):
            with self.subTest(text=text):
                self.assertEqual(from_off(row(text=text)).ingredients_text, "Buğday unu, süt tozu")
        self.assertEqual(from_off(row(text="Şeker<br/>tuz")).ingredients_text, "Şeker\ntuz")
        self.assertEqual(from_off(row(text="Tuz <1, su")).ingredients_text, "Tuz <1, su")

    def test_blank_text_is_missing_text(self):
        for blank in (" \n ", "_", "&nbsp;", "()", "- 12 %"):
            with self.subTest(blank=blank):
                record = from_off(row(text=blank))
                self.assertEqual((record.ingredients_text, record.ingredients_lang), (None, None))

    def test_impossible_nutrition_is_unknown(self):
        record = from_off(row(nutriments=[{"name": "sugars", "100g": 250.0}, {"name": "salt", "100g": -1.0},
                                          {"name": "fat", "100g": float("nan")}, {"name": "sodium", "100g": None}]))
        self.assertEqual({v for v in record.nutrition.values()}, {None})

    def test_unusable_rows_are_left_out(self):
        for over in ({"code": "123"}, {"code": "abc"}, {"last_modified_t": None}, {"created_t": None, "last_image_t": None}):
            with self.subTest(over=over):
                self.assertIsNone(from_off(row(**over)))


class DatabaseCase(unittest.TestCase):
    def setUp(self):
        self.connection = db.connect(fresh_database(self), autocommit=True)
        self.addCleanup(self.connection.close)

    def one(self, sql, *parameters):
        return self.connection.execute(sql, parameters).fetchone()[0]


class MigrationTest(DatabaseCase):
    def test_runs_once(self):
        self.assertEqual(db.migrate(self.connection), [name for _, name, _ in db.migration_files()])
        self.assertEqual(db.migrate(self.connection), [])

    def test_a_failing_step_leaves_nothing_behind(self):
        steps = [(1, "0001_ok.sql", "CREATE TABLE products.a (id int)"), (2, "0002_bad.sql", "CREATE TABLE products.a (id int)")]
        with self.assertRaises(errors.DuplicateTable):
            db.migrate(self.connection, steps)
        self.assertIsNone(self.one("SELECT to_regclass('products.a')"))

    def test_an_applied_step_must_not_change(self):
        db.migrate(self.connection, [(1, "0001_a.sql", "SELECT 1")])
        with self.assertRaisesRegex(RuntimeError, "changed after"):
            db.migrate(self.connection, [(1, "0001_a.sql", "SELECT 2")])

    def test_old_code_refuses_a_newer_database(self):
        db.migrate(self.connection, [(1, "0001_a.sql", "SELECT 1"), (2, "0002_b.sql", "SELECT 1")])
        with self.assertRaisesRegex(RuntimeError, "newer"):
            db.migrate(self.connection, [(1, "0001_a.sql", "SELECT 1")])


class StoreTest(DatabaseCase):
    def setUp(self):
        super().setUp()
        db.migrate(self.connection)

    def load(self, *rows):
        return store.load(self.connection, [from_off(r) for r in rows])

    def read(self, version="v1"):
        return store.read_labels(self.connection, DICTIONARY, version)

    def test_loading_twice_changes_nothing(self):
        self.assertEqual(self.load(row(), row("8690000000024")), (2, 2))
        self.assertEqual(self.load(row(), row("8690000000024")), (0, 0))
        self.assertEqual(self.one("SELECT count(*) FROM products.product"), 2)
        self.assertEqual(self.one("SELECT count(*) FROM products.product_category"), 4)

    def test_a_changed_label_is_a_new_row_and_the_old_one_stays(self):
        self.load(row())
        self.load(row(text="Pirinç unu, şeker.", modified=T0 + DAY))
        texts = self.connection.execute("SELECT ingredients_text FROM products.product_label ORDER BY source_version").fetchall()
        self.assertEqual([t for t, in texts], ["Buğday unu, şeker, tuz.", "Pirinç unu, şeker."])
        self.assertEqual(self.one("SELECT ingredients_text FROM products.current_label"), "Pirinç unu, şeker.")

    def test_a_label_that_changes_back_is_current_again(self):
        self.load(row())
        self.load(row(text="Pirinç unu.", modified=T0 + DAY))
        self.load(row(modified=T0 + 2 * DAY))
        self.assertEqual(self.one("SELECT ingredients_text FROM products.current_label"), "Buğday unu, şeker, tuz.")
        self.assertEqual(self.one("SELECT count(*) FROM products.product_label"), 3)

    def test_an_edit_that_changes_nothing_we_keep_adds_no_row(self):
        self.load(row())
        self.assertEqual(self.load(row(modified=T0 + DAY, categories_tags=["en:snacks"])), (1, 0))

    def test_an_older_export_does_not_replace_a_newer_label(self):
        self.load(row(modified=T0))
        self.assertEqual(self.load(row(modified=T0 + 2 * DAY)), (1, 0), "newer record, same label")
        old = row(text="Eski metin.", modified=T0 + DAY, brands="Eski marka", categories_tags=["en:teas"])
        self.assertEqual(self.load(old), (0, 0))
        self.assertEqual(self.one("SELECT brand FROM products.product"), "Örnek")
        self.assertEqual(self.one("SELECT count(*) FROM products.product_category WHERE category = 'en:teas'"), 0)

    def test_text_in_another_language_is_stored_but_not_read(self):
        self.load(row(ingredients_text=[{"lang": "main", "text": "Sugar. May contain milk."}], lang="en"))
        self.assertEqual((self.one("SELECT ingredients_lang FROM products.product_label"), self.read()), ("en", 0))

    def test_a_label_row_cannot_be_updated(self):
        self.load(row())
        with self.assertRaises(errors.RestrictViolation):
            self.connection.execute("UPDATE products.product_label SET ingredients_text = 'x'")

    def test_constraints_reject_bad_rows(self):
        self.load(row())
        for name, sql, error in (
            ("empty text is not 'no text'", "INSERT INTO products.product_label (product_id, source, source_version, seen_on, ingredients_text, content_sha256) SELECT id, 'off-turkiye', now(), now(), ' ', repeat('a', 64) FROM products.product", errors.CheckViolation),
            ("sugar above 100 g", "INSERT INTO products.product_label (product_id, source, source_version, seen_on, sugars_g, content_sha256) SELECT id, 'off-turkiye', now(), now(), 101, repeat('a', 64) FROM products.product", errors.CheckViolation),
            ("unregistered source", "INSERT INTO products.product_label (product_id, source, source_version, seen_on, content_sha256) SELECT id, 'market', now(), now(), repeat('a', 64) FROM products.product", errors.CheckViolation),
            ("label without a product", "INSERT INTO products.product_label (product_id, source, source_version, seen_on, content_sha256) VALUES (999, 'off-turkiye', now(), now(), repeat('a', 64))", errors.ForeignKeyViolation),
            ("same barcode twice", "INSERT INTO products.product (barcode, record_version) SELECT barcode, now() FROM products.product", errors.UniqueViolation),
            ("concept without a reading", "INSERT INTO products.product_concept SELECT id, 'en:wheat', 'contains' FROM products.product_label", errors.ForeignKeyViolation),
        ):
            with self.subTest(name), self.assertRaises(error):
                self.connection.execute(sql)

    def test_reading_links_concepts_and_counts_what_it_cannot_read(self):
        self.load(row(text="Buğday unu, şeker, qxzvjwq. Eser miktarda süt içerebilir."), row("8690000000024", text=None))
        self.assertEqual(self.read(), 1, "a product without text has no reading; that is not 'contains nothing'")
        linked = set(self.connection.execute("SELECT concept_id, relation FROM products.product_concept").fetchall())
        self.assertIn(("en:sugar", "contains"), linked)
        self.assertIn(("en:milk", "may_contain"), linked)
        self.assertNotIn(("en:milk", "contains"), linked)
        phrases, unread, words = self.connection.execute(
            "SELECT phrase_count, unread_count, unread_phrases FROM products.label_reading").fetchone()
        self.assertEqual((phrases, unread, words), (4, 1, ["qxzvjwq"]))

    def test_a_label_is_read_as_the_scan_reads_it(self):
        """"Son" is a leftover of "son tüketim", not the French word for bran, and the warning covers its own line only."""
        reading = store.read_label(DICTIONARY, "Şeker, su, son")
        self.assertEqual((reading.unread, reading.concepts), (["son"], {("en:sugar", "contains"), ("en:water", "contains")}))
        reading = store.read_label(DICTIONARY, "Buğday unu\nSüt içerebilir.")
        self.assertEqual(reading.concepts, {("en:wheat-flour", "contains"), ("en:milk", "may_contain")})

    def test_labels_are_read_again_only_when_the_dictionary_changes(self):
        self.load(row())
        self.assertEqual([self.read(), self.read(), self.read("v2")], [1, 0, 1])
        self.assertEqual(self.one("SELECT count(*) FROM products.label_reading"), 1)

    def test_no_column_can_hold_a_person_or_a_condition(self):
        columns = {c for c, in self.connection.execute(
            "SELECT column_name FROM information_schema.columns WHERE table_schema = 'products'")}
        self.assertFalse({c for c in columns if any(word in c for word in ("condition", "user", "profile", "image", "creator"))})


class SkipPolicyTest(unittest.TestCase):
    def test_ci_never_skips_the_database_tests(self):
        if os.environ.get("CI"):
            self.assertTrue(os.environ.get("NUTRISCAN_TEST_PG_DSN"))


if __name__ == "__main__":
    unittest.main()
