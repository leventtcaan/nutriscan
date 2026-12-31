"""The service knows which environment it runs in and refuses to start on missing or contradictory settings."""
import os
import unittest
from unittest import mock

from fastapi.testclient import TestClient

from api_fixtures import DICTIONARY, DRAFT_ROWS, conditions_file
from nutriscan.api import create_app
from nutriscan.api.settings import SettingsError, load

SERVER = {"NUTRISCAN_ENV": "production", "NUTRISCAN_GIT_REVISION": "0123456789ab", "FORWARDED_ALLOW_IPS": "10.77.0.0/24"}


def environment(**values):
    """os.environ with none of our own variables except `values`."""
    clean = {k: v for k, v in os.environ.items() if not k.startswith("NUTRISCAN_") and k != "FORWARDED_ALLOW_IPS"}
    return mock.patch.dict(os.environ, {**clean, **values}, clear=True)


class LoadTest(unittest.TestCase):
    def assertRefused(self, word, **changes):
        values = {k: v for k, v in {**SERVER, **changes}.items() if v is not None}
        with self.assertRaises(SettingsError) as caught:
            load(values)
        self.assertIn(word, str(caught.exception))
        return str(caught.exception)

    def test_a_developer_needs_no_setting(self):
        settings = load({})
        self.assertEqual((settings.environment, settings.rate_limit_per_minute), ("local", 60))

    def test_complete_server_settings_are_accepted(self):
        for name in ("staging", "production"):
            self.assertEqual(load({**SERVER, "NUTRISCAN_ENV": name}).environment, name)

    def test_unknown_environment(self):
        self.assertRefused("NUTRISCAN_ENV", NUTRISCAN_ENV="prod")

    def test_a_server_must_know_its_version(self):
        self.assertRefused("NUTRISCAN_GIT_REVISION", NUTRISCAN_GIT_REVISION=None)
        self.assertRefused("NUTRISCAN_GIT_REVISION", NUTRISCAN_GIT_REVISION="nogit")

    def test_a_server_must_name_its_proxy(self):
        for value in (None, "", "*", "10.77.0.0/24,*", "0.0.0.0/0", "::/0", "proxy"):
            with self.subTest(value):
                self.assertRefused("FORWARDED_ALLOW_IPS", FORWARDED_ALLOW_IPS=value)

    def test_rate_limit(self):
        self.assertRefused("NUTRISCAN_RATE_LIMIT_PER_MINUTE", NUTRISCAN_RATE_LIMIT_PER_MINUTE="0")     # off on a server
        self.assertRefused("NUTRISCAN_RATE_LIMIT_PER_MINUTE", NUTRISCAN_RATE_LIMIT_PER_MINUTE="many")
        self.assertEqual(load({"NUTRISCAN_RATE_LIMIT_PER_MINUTE": "0"}).rate_limit_per_minute, 0)

    def test_a_misspelt_setting_is_not_ignored(self):
        self.assertRefused("NUTRISCAN_RATE_LIMIT", NUTRISCAN_RATE_LIMIT="5")

    def test_the_database_of_another_environment(self):
        dsn = "host=db dbname=nutriscan_staging user=app password=gizli-parola"
        message = self.assertRefused("NUTRISCAN_PRODUCTS_DSN", NUTRISCAN_PRODUCTS_DSN=dsn)
        self.assertNotIn("gizli-parola", message)
        self.assertEqual(load({**SERVER, "NUTRISCAN_ENV": "staging", "NUTRISCAN_PRODUCTS_DSN": dsn}).environment, "staging")

    def test_the_pack_store_of_another_environment(self):
        dsn = "host=db dbname=nutriscan_staging user=yazar"           # this account writes: a mistake here changes data
        self.assertRefused("NUTRISCAN_PACKS_DSN", NUTRISCAN_PACKS_DSN=dsn)
        self.assertEqual(load({**SERVER, "NUTRISCAN_ENV": "staging", "NUTRISCAN_PACKS_DSN": dsn}).environment, "staging")

    def test_every_problem_is_listed_at_once(self):
        message = self.assertRefused("FORWARDED_ALLOW_IPS", FORWARDED_ALLOW_IPS=None, NUTRISCAN_GIT_REVISION=None)
        self.assertIn("NUTRISCAN_GIT_REVISION", message)


class AppTest(unittest.TestCase):
    def app(self, **values):
        path = conditions_file()
        self.addCleanup(path.unlink)
        with environment(**values):
            return create_app(rules=DRAFT_ROWS, conditions_path=path, dictionary=DICTIONARY)

    def test_a_server_uses_only_the_reviewed_table(self):
        # demo_service.py hands create_app the draft rows as if they were reviewed; no caller may do that on a server.
        for name in ("staging", "production"):
            with self.subTest(name), self.assertRaisesRegex(SettingsError, "rules"):
                self.app(**{**SERVER, "NUTRISCAN_ENV": name})

    def test_the_demo_script_does_not_start_in_production(self):
        from test_demo_service import DEMO
        with environment(**SERVER), self.assertRaises(SettingsError):
            DEMO.demo_app()

    def test_health_names_the_environment(self):
        self.assertEqual(TestClient(self.app()).get("/healthz").json()["environment"], "local")
        self.assertEqual(TestClient(self.app(NUTRISCAN_ENV="demo")).get("/healthz").json()["environment"], "demo")

    def test_ready_only_when_a_label_can_be_read(self):
        c = TestClient(self.app())
        self.assertEqual((c.get("/readyz").status_code, c.get("/readyz").json()["status"]), (200, "ready"))
        with mock.patch("nutriscan.api.app.pipeline.analyze", side_effect=OSError("gizli")):
            r = c.get("/readyz")
            self.assertEqual((r.status_code, r.json()["status"]), (503, "not_ready"))
            self.assertNotIn("gizli", r.text)
            self.assertEqual(c.get("/healthz").status_code, 200)          # alive, so nobody restarts it in a loop

    def test_server_app(self):
        with environment(**SERVER):
            c = TestClient(create_app())
        self.assertEqual(c.get("/readyz").json()["environment"], "production")
        for path in ("/docs", "/redoc", "/openapi.json"):
            self.assertEqual(c.get(path).status_code, 404, path)
        r = c.options("/v1/analyses", headers={"origin": "https://example.com", "access-control-request-method": "POST"})
        self.assertNotIn("access-control-allow-origin", r.headers)            # no website may call the service

    def test_docs_stay_for_developers(self):
        self.assertEqual(TestClient(self.app()).get("/openapi.json").status_code, 200)


if __name__ == "__main__":
    unittest.main()
