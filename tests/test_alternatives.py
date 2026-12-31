"""POST /v1/alternatives (Ö-16): who may be a candidate, what every answer must say, and what happens without a database."""
import logging
import os
import unittest
from datetime import date, datetime, timezone
from unittest import mock

from fastapi.testclient import TestClient

from api_fixtures import DICTIONARY, conditions_file
from nutriscan.api import create_app
from pg_cluster import fresh_database, psycopg
from test_api_contract import response_schema, validator

try:
    from nutriscan.products import alternatives, db, store
    from nutriscan.products.off_record import from_off
    from test_products_store import row
except ImportError:
    raise unittest.SkipTest("the products extra is not installed") from None

URL = "/v1/alternatives"
BODY = {"category": "en:biscuits", "conditions": ["colyak"]}
CLEAN = "Pirinç unu, şeker, tuz."


def rule(rule_id, condition, kind, target="", outcome="Doğrulanamadı", bands="", after=""):
    return {"kural_id": rule_id, "durum": condition, "kural_turu": kind, "hedef": target, "muaf": "", "bantlar": bands,
            "bagimlilik": after, "sonuc": outcome, "aciklama_tr": "Test satırı", "kaynak_id": "test", "durum_satir": "etkin",
            "yazan": "Test C", "kontrol_eden_1": "Test A", "kontrol_eden_2": "Test B"}


# Same shapes as the product table, fixed here so that a content change there cannot move these tests.
RULES = [
    rule("CEL-1", "colyak", "varlik", "en:gluten|en:wheat|en:wheat-flour", "Uygun değil"),
    rule("CEL-2", "colyak", "icerebilir", "en:gluten|en:wheat|en:wheat-flour", "Dikkat"),
    rule("CEL-3", "colyak", "varsayilan"),
    rule("LAK-1", "laktoz_intoleransi", "varlik", "en:milk|en:yogurt|en:lactose", "Dikkat"),
    rule("LAK-2", "laktoz_intoleransi", "varsayilan"),
    rule("HT-1", "hipertansiyon", "eksik_veri", "sodyum_g_100"),
    rule("HT-2", "hipertansiyon", "miktar", "sodyum_g_100", "", "her_ikisi:0.12=Doğrulanamadı|>=Dikkat"),
    rule("DM-1", "diyabet", "miktar", "sekerler_g_100", "", "kati:5=Doğrulanamadı|>=Dikkat;sivi:2.5=Doğrulanamadı|>=Dikkat"),
    rule("PKU-1", "fenilketonuri", "varlik", "E951"),
    rule("PKU-2", "fenilketonuri", "varsayilan"),
]


def app_client(test_case, dsn=None, limit=0):
    path = conditions_file()
    test_case.addCleanup(path.unlink)
    catalog = alternatives.ProductCatalog(dsn, today=lambda: date(2024, 6, 1)) if dsn else None
    with mock.patch.dict(os.environ):
        os.environ.pop(db.DSN_VARIABLE, None)                # a developer's own product database must not answer here
        return TestClient(create_app(rules=RULES, conditions_path=path,
                                     dictionary=DICTIONARY, rate_limit_per_minute=limit, catalog=catalog))


class ProductCase(unittest.TestCase):
    def setUp(self):
        self.dsn = fresh_database(self)
        with db.connect(self.dsn, autocommit=True) as connection:
            db.migrate(connection)

    def store(self, *rows):
        with db.connect(self.dsn, autocommit=True) as connection:
            store.load(connection, [from_off(r) for r in rows])
            store.read_labels(connection, DICTIONARY, "test")


class CandidateTest(ProductCase):
    def get(self, *conditions, category="en:biscuits"):
        response = app_client(self, self.dsn).post(URL, json={"category": category, "conditions": list(conditions)})
        self.assertEqual(response.status_code, 200, response.text)
        errors = list(validator(response_schema(URL, "post", "200")).iter_errors(response.json()))
        self.assertEqual([e.message for e in errors], [])
        return response.json()

    def codes(self, *conditions):
        return [c["barcode"] for c in self.get(*conditions)["candidates"]]

    def test_a_label_with_a_finding_is_not_a_candidate(self):
        self.store(row("8690000000017", "Buğday unu, şeker."), row("8690000000024", CLEAN),
                   row("8690000000031", "Pirinç unu, şeker. Eser miktarda buğday içerebilir."))
        self.assertEqual(self.codes("colyak"), ["8690000000024"])

    def test_every_selected_condition_must_be_clear(self):
        self.store(row("8690000000017", "Pirinç unu, süt."), row("8690000000024", CLEAN))
        self.assertEqual(set(self.codes("colyak")), {"8690000000017", "8690000000024"})
        self.assertEqual(self.codes("colyak", "laktoz_intoleransi"), ["8690000000024"])

    def test_missing_unread_or_foreign_text_is_never_read_as_absent(self):
        self.store(row("8690000000017", None), row("8690000000024", "Pirinç unu, qxzvjwq."),
                   row("8690000000031", ingredients_text=[{"lang": "main", "text": "Rice, sugar, salt"}], lang="en"))
        body = self.get("colyak")
        self.assertEqual((body["candidates"], body["checked"]), ([], {"products": 3, "readable_labels": 0}))

    def test_a_label_that_names_no_ingredient_is_not_a_candidate(self):
        self.store(row(text="Eser miktarda susam içerebilir."), row("8690000000024", "İçindekiler: 12"))
        self.assertEqual(self.codes("colyak"), [])

    def test_records_that_hide_an_ingredient_are_not_candidates(self):
        """Shapes met in the real export: a brand typed as the ingredient list, a compound food, a name that says more."""
        named = lambda name: [{"lang": "main", "text": name}]                                           # noqa: E731
        self.store(row("8690000000017", "Eker", product_name=named("Meyveli içecek")),
                   row("8690000000024", "Beyaz çikolata"), row("8690000000031", "Şeker, kek (4)"),
                   row("8690000000048", "Şeker, su", product_name=named("Çilekli Probiyotik Yoğurt")),
                   row("8690000000055", "Şeker, su", product_name=named("Limonata")))
        self.assertEqual(self.codes("laktoz_intoleransi"), ["8690000000055"])
        self.assertNotIn("8690000000031", self.codes("colyak"))

    def test_the_sources_allergen_fields_only_take_products_off_the_list(self):
        self.store(row("8690000000017", CLEAN, traces_tags=["en:gluten"]), row("8690000000024", CLEAN, allergens_tags=["en:gluten"]),
                   row("8690000000031", CLEAN, traces_tags=["tr:bilinmeyen"]), row("8690000000048", CLEAN, allergens_tags=["en:milk"]),
                   row("8690000000055", "Buğday unu."))
        self.assertEqual(self.codes("colyak"), ["8690000000048"])
        self.assertEqual(self.codes("laktoz_intoleransi"), ["8690000000017", "8690000000024", "8690000000055"])

    def test_labels_loaded_before_the_allergen_fields_are_not_candidates(self):
        self.store(row(text=CLEAN))
        with db.connect(self.dsn, autocommit=True) as connection:
            connection.execute("ALTER TABLE products.product_label DISABLE TRIGGER product_label_append_only")
            connection.execute("UPDATE products.product_label SET declared_traces = NULL")
        self.assertEqual(self.codes("colyak"), [])

    def test_a_package_not_seen_for_24_months_is_not_a_candidate(self):
        day = lambda *d: int(datetime(*d, 12, tzinfo=timezone.utc).timestamp())                         # noqa: E731
        self.store(row("8690000000017", CLEAN, last_image_t=day(2022, 6, 1)), row("8690000000024", CLEAN, last_image_t=day(2022, 5, 31)))
        self.assertEqual(self.codes("colyak"), ["8690000000017"])

    def test_every_source_allergen_is_a_dictionary_concept(self):
        self.assertFalse(set(alternatives.SOURCE_ALLERGENS.values()) - DICTIONARY.concepts.keys())

    def test_a_name_that_contradicts_the_label(self):
        self.store(row(text=CLEAN, product_name=[{"lang": "main", "text": "Buğdaylı Bisküvi"}]))
        self.assertEqual(self.codes("colyak"), [])

    def test_a_label_not_yet_read_is_not_a_candidate(self):
        with db.connect(self.dsn, autocommit=True) as connection:
            store.load(connection, [from_off(row(text=CLEAN))])
        self.assertEqual(self.codes("colyak"), [])

    def test_only_the_newest_label_counts(self):
        self.store(row(text=CLEAN))
        self.store(row(text="Buğday unu.", modified=1_800_000_000))
        self.assertEqual(self.codes("colyak"), [])

    def test_a_missing_nutrition_value_is_not_a_low_value(self):
        low = [{"name": "salt", "100g": 0.05}]
        self.store(row("8690000000017", CLEAN, nutriments=[]), row("8690000000024", CLEAN, nutriments=low))
        self.assertEqual(self.codes("hipertansiyon"), ["8690000000024"])

    def test_an_unknown_basis_must_pass_both_limits(self):
        sugars = lambda grams: [{"name": "sugars", "100g": grams}]                                      # noqa: E731
        self.store(row("8690000000017", CLEAN, nutriments=sugars(3.0)), row("8690000000024", CLEAN, nutriments=sugars(2.0)),
                   row("8690000000031", CLEAN, nutriments=[]))          # no value: DM has no missing-data row here
        self.assertEqual(self.codes("diyabet"), ["8690000000024"])

    def test_a_condition_whose_rules_cannot_warn_gives_no_candidates(self):
        self.store(row(text=CLEAN))
        body = self.get("fenilketonuri")          # its rows never say more than "Doğrulanamadı"
        self.assertEqual((body["candidates"], body["unscreened_conditions"]), ([], ["fenilketonuri"]))
        self.assertEqual(self.get("colyak", "fenilketonuri")["candidates"], [], "one unscreened condition empties the list")

    def test_a_warning_on_the_photos_takes_a_product_off_the_list(self):
        self.store(row("8690000000017", CLEAN), row("8690000000024", CLEAN))
        with db.connect(self.dsn, autocommit=True) as connection:
            store.load_photos(connection, [("8690000000017", ["Eser miktarda gluten içerebilir."], None)])
        self.assertEqual(self.codes("colyak"), ["8690000000024"])

    def test_newest_label_first_and_other_categories_left_out(self):
        self.store(row("8690000000017", CLEAN, last_image_t=1_680_000_000), row("8690000000024", CLEAN, last_image_t=1_690_000_000),
                   row("8690000000031", CLEAN, categories_tags=["en:teas"]))
        self.assertEqual(self.codes("colyak"), ["8690000000024", "8690000000017"])

    def test_every_candidate_carries_date_source_and_warning(self):
        self.store(row(text=CLEAN))
        body = self.get("colyak")
        candidate, = body["candidates"]
        self.assertEqual(candidate["label"]["seen_on"], "2023-11-09")
        self.assertEqual(candidate["label"]["source"], "off-turkiye")
        self.assertIn(candidate["barcode"], candidate["label"]["url"])
        self.assertEqual(candidate["warning_tr"], "Alırken etikete yine bak.")
        self.assertIn("Alırken etikete yine bak.", body["notice_tr"])
        self.assertEqual(candidate["why_tr"], ["Kayıtlı içindekiler listesinin tamamı okundu (3 ifade).",
                                               "Kayıtta şu durumlar için olumsuz kural çalışmadı: Çölyak.",
                                               "Paket kaynakta en son 09.11.2023 tarihinde görüldü."])
        self.assertIn("ODbL", body["attribution"]["text_tr"])

    def test_no_answer_calls_a_product_suitable(self):
        self.store(row(text=CLEAN))
        self.assertNotRegex(str(self.get("colyak")).casefold(), r"\buygun\b|güvenli|zararsız|önerilir")

    def test_conditions_are_never_logged(self):
        self.store(row(text=CLEAN))
        with self.assertLogs("nutriscan", logging.DEBUG) as logs:
            logging.getLogger("nutriscan").debug("marker")
            self.get("colyak")
        self.assertFalse([line for line in logs.output if "colyak" in line])


class ReportTest(ProductCase):
    """The measured counts use the same gate as the endpoint."""

    def test_counts(self):
        from nutriscan.products import report
        self.store(row("8690000000017", CLEAN), row("8690000000024", "Pirinç unu, qxzvjwq."), row("8690000000031", None))
        with db.connect(self.dsn) as connection, mock.patch.object(report, "load_rules", lambda **_: RULES):
            out = report.measure(connection, today=date(2024, 6, 1))
        self.assertEqual([out["coverage"][k] for k in ("products", "with_ingredients", "readable")], [3, 2, 1])
        self.assertEqual((out["active"]["total"]["colyak"], out["active"]["total"]["fenilketonuri"]), (1, None))


class ScreeningTest(unittest.TestCase):
    def test_only_rules_that_can_warn_can_screen(self):
        self.assertEqual({c: alternatives.can_screen(c, RULES) for c in ("colyak", "hipertansiyon", "fenilketonuri", "kronik_bobrek")},
                         {"colyak": True, "hipertansiyon": True, "fenilketonuri": False, "kronik_bobrek": False})

    def test_a_finding_counts_even_when_its_outcome_is_mild(self):
        label = {"name": None, "ingredients_text": "Su, tatlandırıcı (aspartam).", "sugars_g": None, "carbohydrate_g": None,
                 "salt_g": None, "sodium_g": None, "declared_allergens": [], "declared_traces": [], "statements": []}
        self.assertIsNone(alternatives.passes(label, ["fenilketonuri"], DICTIONARY, RULES))
        self.assertIsNotNone(alternatives.passes({**label, "ingredients_text": "Su, şeker."}, ["fenilketonuri"], DICTIONARY, RULES))

    def test_an_unread_warning_on_the_photos_is_not_an_absent_one(self):
        label = {"name": None, "ingredients_text": CLEAN, "sugars_g": None, "carbohydrate_g": None, "salt_g": None, "sodium_g": None,
                 "declared_allergens": [], "declared_traces": []}
        passes = lambda *said: alternatives.passes({**label, "statements": list(said)}, ["colyak"], DICTIONARY, RULES)      # noqa: E731
        self.assertIsNotNone(passes("Eser miktarda fındık içerebilir."))
        self.assertIsNone(passes("Eser miktarda fındık ve bugdqy içerebilir."))


class WithoutDatabaseTest(unittest.TestCase):
    ANALYSIS = {"ingredients_text": "Buğday unu.", "conditions": ["colyak"]}

    def assert_unavailable(self, c):
        response = c.post(URL, json=BODY)
        self.assertEqual((response.status_code, response.headers["content-type"]), (503, "application/problem+json"))
        self.assertNotRegex(response.text, r"127\.0\.0\.1|port|psycopg|dbname")
        analysis = c.post("/v1/analyses", json=self.ANALYSIS)
        self.assertEqual((analysis.status_code, analysis.json()["results"][0]["outcome"]), (200, "NOT_SUITABLE"))

    def test_off_by_default(self):
        c = app_client(self)
        self.assert_unavailable(c)
        self.assertEqual(c.get("/healthz").json()["dependencies"]["postgresql"], "disabled")

    def test_unreachable_database(self):
        c = app_client(self, "host=127.0.0.1 port=1 dbname=x")
        self.assert_unavailable(c)
        self.assertEqual(c.get("/healthz").json()["dependencies"]["postgresql"], "unavailable")

    def test_database_without_the_schema(self):
        self.assert_unavailable(app_client(self, fresh_database(self)))

    def test_database_lost_while_running_and_back_again(self):
        dsn = fresh_database(self)
        with db.connect(dsn, autocommit=True) as connection:
            db.migrate(connection)
        c = app_client(self, dsn)
        name = psycopg.conninfo.conninfo_to_dict(dsn)["dbname"]
        with db.connect(psycopg.conninfo.make_conninfo(dsn, dbname="postgres"), autocommit=True) as admin:
            admin.execute(f"ALTER DATABASE {name} WITH ALLOW_CONNECTIONS false")
            self.assert_unavailable(c)
            admin.execute(f"ALTER DATABASE {name} WITH ALLOW_CONNECTIONS true")
        self.assertEqual(c.post(URL, json=BODY).status_code, 200)

    def test_a_full_house_is_refused_at_once(self):
        catalog = alternatives.ProductCatalog("host=127.0.0.1 port=1 dbname=x")
        for _ in range(alternatives.MAX_PARALLEL):
            catalog._slots.acquire()
        with self.assertRaises(alternatives.Unavailable):
            catalog.find("en:x", ["colyak"], DICTIONARY, RULES)


class RequestTest(unittest.TestCase):
    def test_bad_requests(self):
        c = app_client(self)
        for params in ({"conditions": ["colyak"]}, {"category": "en:biscuits"}, {**BODY, "user": "x"}, {"category": "biscuits", "conditions": ["colyak"]}, {"category": "en:x\0", "conditions": ["colyak"]},
                       {"category": "en:biscuits", "conditions": ["astim"]}, {"category": "en:x", "conditions": ["colyak", "colyak"]},
                       {"category": "en:x", "conditions": [f"c{'_' * i}" for i in range(11)]}):
            with self.subTest(params=params):
                response = c.post(URL, json=params)
                self.assertEqual(response.status_code, 422)
                self.assertEqual(list(validator(response_schema(URL, "post", "422")).iter_errors(response.json())), [])

    def test_has_its_own_rate_limit(self):
        c = app_client(self, limit=1)
        self.assertEqual([c.post(URL, json=BODY).status_code for _ in range(2)], [503, 429])
        self.assertEqual(c.post("/v1/analyses", json=WithoutDatabaseTest.ANALYSIS).status_code, 200)


if __name__ == "__main__":
    unittest.main()
