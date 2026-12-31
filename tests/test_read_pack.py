"""A package nobody knows is read from its photo by a language model (Ö-28). It copies what is printed; the rules decide."""
import base64
import json
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest import mock

from api_fixtures import DICTIONARY, conditions_file, reviewed_rows
from fastapi.testclient import TestClient
from nutriscan.api import create_app
from nutriscan.api.settings import SettingsError, load
from nutriscan.explain import lists, packs, words
from nutriscan.explain.packs import PackReader, PackUnreadable, reader_from_env
from test_api_contract import response_schema, validator
from test_api_settings import SERVER

URL = "/v1/packs"
JPEG = base64.b64encode(b"\xff\xd8\xff\xe0 a photo").decode()
PRINTED = {"name": "Sütlü Gofret", "brand": "Deneme", "ingredients_text": "Şeker, buğday unu, süt tozu.",
           "statements": ["Eser miktarda fındık içerebilir."], "complete": True,
           "nutrition": {"basis": "per_100g", "sugars_g": 31.5, "salt_g": 0.2, "energy_kcal": None}}


def reader(**over):
    return PackReader(mock.Mock(return_value=json.dumps({**PRINTED, **over}, ensure_ascii=False)))


class ReaderTest(unittest.TestCase):
    def test_reads_what_is_printed(self):
        pack = reader().read([JPEG])
        self.assertEqual((pack.name, pack.brand, pack.ingredients_text, pack.complete), ("Sütlü Gofret", "Deneme", "Şeker, buğday unu, süt tozu.", True))
        self.assertEqual((pack.statements, pack.basis), (("Eser miktarda fındık içerebilir.",), "per_100g"))
        self.assertEqual(pack.nutrition, {"sugars_g": 31.5, "salt_g": 0.2})

    def test_only_the_photos_are_sent(self):
        ask = mock.Mock(return_value=json.dumps(PRINTED))
        PackReader(ask).read([JPEG, JPEG])
        [call] = ask.call_args_list
        self.assertEqual(call.args[1], [JPEG, JPEG])

    def test_a_word_it_could_not_read_makes_the_list_incomplete(self):
        pack = reader(ingredients_text="Şeker, Karabiber T[?], [?], tuz").read([JPEG])
        self.assertEqual(pack.ingredients_text, "Şeker, Karabiber, tuz")
        self.assertFalse(pack.complete)

    def test_impossible_values_are_unknown(self):
        pack = reader(nutrition={"basis": "per_100g", "sugars_g": 310, "salt_g": -1, "fat_g": "3", "protein_g": True, "carbohydrate_g": 5}).read([JPEG])
        self.assertEqual(pack.nutrition, {"carbohydrate_g": 5.0})
        self.assertEqual(reader(nutrition={"basis": "porsiyon", "sugars_g": 5}).read([JPEG]).nutrition, {}, "of what amount is unknown")

    def test_wrong_shapes_are_unknown(self):
        pack = reader(name=7, brand="  ", ingredients_text=["süt"], statements="süt", nutrition=[1], complete="evet").read([JPEG])
        self.assertIsNone(pack)
        self.assertIsNone(reader(name=None, brand="Deneme", ingredients_text="12 %", statements=[], nutrition=None).read([JPEG]), "a brand alone is no product")
        self.assertEqual(len(reader(name="a" * 5000).read([JPEG]).name or ""), 0)

    def test_an_unreadable_answer_is_an_error(self):
        for answer in ("Tabii! İşte", "[1]", '{"name": "a'):
            with self.subTest(answer), self.assertRaises(PackUnreadable):
                PackReader(mock.Mock(return_value=answer)).read([JPEG])

    def test_the_error_carries_nothing_of_the_photo(self):
        with self.assertLogs("nutriscan.api", "WARNING") as logs, self.assertRaises(PackUnreadable):
            PackReader(mock.Mock(side_effect=OSError("secret"))).read([JPEG])
        self.assertNotIn("secret", str(logs.output))

    def test_stops_at_the_daily_limit(self):
        day = mock.Mock(return_value=1)
        one = PackReader(mock.Mock(return_value=json.dumps(PRINTED)), per_day=1, day=day)
        one.read([JPEG])
        with self.assertRaises(PackUnreadable):
            one.read([JPEG])
        day.return_value = 2
        self.assertIsNotNone(one.read([JPEG]))

    def test_off_without_a_key_and_never_without_a_model(self):
        with mock.patch.dict("os.environ", clear=True):
            self.assertIsNone(reader_from_env())
        with mock.patch.dict("os.environ", {"NUTRISCAN_PACKS_API_KEY": "k"}, clear=True), self.assertRaises(RuntimeError):
            reader_from_env()

    def test_a_server_knows_the_settings(self):
        self.assertTrue(load({**SERVER, "NUTRISCAN_PACKS_API_KEY": "k", "NUTRISCAN_PACKS_MODEL": "m", "NUTRISCAN_PACKS_DSN": "d"}).is_server)
        with self.assertRaises(SettingsError):
            load({**SERVER, "NUTRISCAN_PACKS_MODELL": "m"})


class DrippingHandler(BaseHTTPRequestHandler):
    """Sends blank lines without end, as some providers do while the model is still busy."""

    def do_POST(self):
        self.send_response(200)
        self.end_headers()
        try:
            for _ in range(200):
                self.wfile.write(b"\n")
                time.sleep(0.05)
        except OSError:
            pass

    def log_message(self, *_):
        pass


class DeadlineTest(unittest.TestCase):
    def test_an_answer_that_drips_is_given_up(self):
        server = ThreadingHTTPServer(("127.0.0.1", 0), DrippingHandler)
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        here = f"http://127.0.0.1:{server.server_port}/"
        with mock.patch.object(packs, "_URL", here), mock.patch.object(packs, "_TIMEOUT_S", 0.5):
            with self.assertRaises(TimeoutError):
                packs.deepseek("k", "m")("", [JPEG])
        with mock.patch.object(words, "_URL", here), mock.patch.object(words, "_TIMEOUT_S", 0.5):
            with self.assertRaises(TimeoutError):
                words.deepseek("k", "m")("", "")
        with mock.patch.object(lists, "_ASK_URL", here), mock.patch.object(lists, "_ASK_TIMEOUT_S", 0.5):
            with self.assertRaises(TimeoutError):
                lists.deepseek("k", "m")[1]("", "")


class EndpointTest(unittest.TestCase):
    def app(self, pack_reader=None, pack_store=None, **options):
        path = conditions_file()
        self.addCleanup(path.unlink)
        return TestClient(create_app(rules=reviewed_rows(), conditions_path=path, dictionary=DICTIONARY, pack_reader=pack_reader,
                                     pack_store=pack_store, **options))

    def ask(self, client, status=200, **body):
        response = client.post(URL, json={"photos": [JPEG], **body})
        self.assertEqual(response.status_code, status, response.text)
        errors = list(validator(response_schema(URL, "post", str(status))).iter_errors(response.json()))
        self.assertEqual([e.message for e in errors], [])
        return response.json()

    def test_answers_with_the_pack_and_no_result(self):
        product = self.ask(self.app(reader()), barcode="8690000000017")["product"]
        self.assertEqual((product["name"], product["from_photo"], product["label"]["source"]), ("Sütlü Gofret", True, "paket-okuma"))
        self.assertEqual(product["nutrition"], {"basis": "per_100g", "sugars_g": 31.5, "salt_g": 0.2})
        self.assertNotIn("results", product)

    def test_a_front_alone_says_the_foods_in_its_name(self):
        product = self.ask(self.app(reader(ingredients_text=None, statements=[], nutrition=None)))["product"]
        self.assertIsNone(product["ingredients_text"])
        self.assertIsNone(product["barcode"])
        self.assertIn("süt", product["name_foods"])

    def test_nothing_on_the_photo(self):
        nothing = dict.fromkeys(PRINTED)
        self.assertIsNone(self.ask(self.app(reader(**nothing)))["product"])

    def test_keeps_the_answer_only_under_a_barcode(self):
        store = mock.Mock()
        client = self.app(reader(), store)
        self.ask(client)
        store.save.assert_not_called()
        self.ask(client, barcode="8690000000017")
        self.assertEqual([call.args[0] for call in store.save.call_args_list], ["8690000000017"])

    def test_a_store_that_fails_does_not_cost_the_answer(self):
        store = mock.Mock()
        store.save.side_effect = OSError("down")
        self.assertIsNotNone(self.ask(self.app(reader(), store), barcode="8690000000017")["product"])

    def test_is_off_without_a_reader(self):
        with mock.patch.dict("os.environ", {"NUTRISCAN_PACKS_API_KEY": ""}):
            self.ask(self.app(), 503)
        self.ask(self.app(PackReader(mock.Mock(side_effect=OSError))), 503)

    def test_refuses_what_is_no_photo_and_anything_about_a_person(self):
        client = self.app(reader())
        for body in ({"photos": []}, {"photos": [JPEG] * 6}, {"photos": ["düz yazı"]}, {"photos": [base64.b64encode(b"GIF89a").decode()]},
                     {"barcode": "abc"}, {"conditions": ["colyak"]}, {"name": "Ayşe"}):
            with self.subTest(str(body)[:40]):
                self.ask(client, 422, **body)

    def test_a_refusal_names_the_limit_that_was_passed(self):
        client = self.app(reader())
        for path, body, said in ((URL, {"photos": []}, "En az 1 "), (URL, {"photos": [JPEG] * 6}, "En fazla 5 "),
                                 (URL, {"photos": ["a" * 2_000_001]}, "en fazla 2.000.000 karakter"),
                                 (URL, {"photos": [JPEG], "barcode": "abc"}, "8-14 rakam"),
                                 ("/v1/products", {"front_text": "x" * 2001}, "en fazla 2.000 karakter"),
                                 ("/v1/products", {"front_text": "x"}, "en az 2 karakter"),
                                 ("/v1/products", {}, "yalnız biri"),
                                 ("/v1/lists", {"name": "x" * 121}, "en fazla 120 karakter"),
                                 ("/v1/alternatives", {"category": "bisküvi", "conditions": ["colyak"]}, "en:biscuits"),
                                 ("/v1/analyses", {"ingredients_text": "x" * 8001, "conditions": ["colyak"]}, "en fazla 8.000 karakter"),
                                 ("/v1/analyses", {"ingredients_text": "x", "conditions": []}, "En az 1 "),
                                 ("/v1/analyses", {"ingredients_text": "x", "conditions": ["Çö"]}, "küçük ASCII harfler")):
            with self.subTest(path, body=str(body)[:40]):
                response = client.post(path, json=body)
                self.assertEqual(response.status_code, 422)
                self.assertIn(said, response.json()["detail"])

    def test_a_photo_may_be_larger_than_other_requests_but_not_without_end(self):
        client = self.app(reader())
        large = base64.b64encode(b"\xff\xd8\xff" + b"a" * 600_000).decode()
        self.ask(client, photos=[large])
        self.ask(client, 413, photos=[large] * 5 + ["a" * 2_000_000])

    def test_has_its_own_small_quota(self):
        client = self.app(reader(), rate_limit_per_minute=60)
        self.assertEqual([client.post(URL, json={"photos": [JPEG]}).status_code for _ in range(13)].count(429), 1)


try:
    from nutriscan.products import db, store
    from nutriscan.products.packs import PackStore
    from test_alternatives import ProductCase, app_client
    from test_products_store import row
except ImportError:
    pass
else:
    class StoreTest(ProductCase):
        def known(self, code="8690000000017", **over):
            PackStore(self.dsn).save(code, reader(**over).read([JPEG]))

        def ask(self, **body):
            response = app_client(self, self.dsn).post("/v1/products", json=body)
            self.assertEqual([e.message for e in validator(response_schema("/v1/products", "post", "200")).iter_errors(response.json())], [])
            return response.json()["products"]

        def test_the_next_person_gets_the_answer_at_once(self):
            self.known()
            [product] = self.ask(barcode="8690000000017")
            self.assertEqual((product["name"], product["ingredients_text"], product["from_photo"]), ("Sütlü Gofret", "Şeker, buğday unu, süt tozu.", True))
            self.assertEqual((product["label"]["source"], product["label"]["url"]), ("paket-okuma", None))
            self.assertEqual(product["pack_statements"], ["Eser miktarda fındık içerebilir."])
            self.assertEqual([p["barcode"] for p in self.ask(front_text="DENEME\nSütlü Gofret")], ["8690000000017"])
            self.assertIn(["8690000000017", "Sütlü Gofret", "Deneme"], app_client(self, self.dsn).get("/v1/catalogue").json()["products"])

        def test_fills_a_record_without_ingredients_and_leaves_a_typed_one_alone(self):
            self.store(row("8690000000017", None), row("8690000000024", "Buğday unu."))
            self.known("8690000000017")
            self.known("8690000000024")
            [filled] = self.ask(barcode="8690000000017")
            self.assertEqual((filled["name"], filled["ingredients_text"], filled["from_photo"]), ("Deneme bisküvi", "Şeker, buğday unu, süt tozu.", True))
            [typed] = self.ask(barcode="8690000000024")
            self.assertEqual((typed["ingredients_text"], typed["from_photo"]), ("Buğday unu.", False))

        def test_a_newer_photo_replaces_the_list_and_a_front_does_not_erase_it(self):
            self.known()
            self.known(ingredients_text="Şeker, mısır unu.", statements=[])
            self.known(ingredients_text=None, statements=[], nutrition=None, name="Gofret")
            [product] = self.ask(barcode="8690000000017")
            self.assertEqual((product["ingredients_text"], product["name"], product["pack_statements"]), ("Şeker, mısır unu.", "Gofret", []))

        def test_a_half_read_list_does_not_replace_a_whole_one(self):
            self.known(statements=[])
            self.known(ingredients_text="Şeker, [?], tuz", statements=["Eser miktarda susam içerebilir."])
            [product] = self.ask(barcode="8690000000017")
            self.assertEqual(product["ingredients_text"], "Şeker, buğday unu, süt tozu.")
            self.assertEqual(product["pack_statements"], ["Eser miktarda susam içerebilir."], "a warning is kept wherever it was read")
            self.known("8690000000024", ingredients_text="Şeker, [?]")
            self.known("8690000000024", ingredients_text="Şeker, tuz, [?]")
            self.assertEqual(self.ask(barcode="8690000000024")[0]["ingredients_text"], "Şeker, tuz")

        def test_a_warning_on_another_side_is_added_once(self):
            self.known()
            for _ in range(2):
                self.known(ingredients_text=None, statements=["Eser miktarda susam içerebilir."])
            self.assertEqual(self.ask(barcode="8690000000017")[0]["pack_statements"],
                             ["Eser miktarda fındık içerebilir.", "Eser miktarda susam içerebilir."])

        def test_a_front_does_not_make_an_old_list_new(self):
            self.known()
            with db.connect(self.dsn, autocommit=True) as connection:
                connection.execute("UPDATE products.read_pack SET read_on = '2024-01-01'")
            self.known(ingredients_text=None, statements=[], nutrition=None)
            self.assertEqual(self.ask(barcode="8690000000017")[0]["label"]["seen_on"], "2024-01-01")
            self.known()
            self.assertNotEqual(self.ask(barcode="8690000000017")[0]["label"]["seen_on"], "2024-01-01")

        def test_the_table_holds_nothing_about_who_asked(self):
            with db.connect(self.dsn) as connection:
                columns = {name for name, in connection.execute(
                    "SELECT column_name FROM information_schema.columns WHERE table_schema = 'products' AND table_name = 'read_pack'")}
            self.assertEqual(columns, {"barcode", "name", "brand", "ingredients_text", "complete", "statements", "basis", "read_on",
                                       *store.NUTRIENT_COLUMNS})


if __name__ == "__main__":
    unittest.main()
