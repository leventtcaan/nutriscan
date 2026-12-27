"""Static checks of the production setup. The setup itself is rehearsed in the "yayin" workflow."""
import pathlib
import re
import unittest

import yaml

ROOT = pathlib.Path(__file__).resolve().parents[1]
FOLDER = ROOT / "infra/yayin"
COMPOSE = yaml.safe_load((FOLDER / "docker-compose.yml").read_text(encoding="utf-8"))
SERVICES = COMPOSE["services"]
CADDYFILE = (FOLDER / "caddy/Caddyfile").read_text(encoding="utf-8")
WORKFLOWS = {path.name: yaml.safe_load(path.read_text(encoding="utf-8")) for path in (ROOT / ".github/workflows").glob("*.yml")}


class ProductionTest(unittest.TestCase):
    def test_only_the_proxy_is_reachable(self):
        self.assertEqual([name for name, service in SERVICES.items() if "ports" in service], ["caddy"])

    def test_the_two_slots_differ_only_in_name_and_image(self):
        mavi, yesil = ({k: v for k, v in SERVICES[name].items() if k not in ("image", "profiles")} for name in ("mavi", "yesil"))
        self.assertEqual(mavi, yesil)

    def test_only_the_inner_network_may_name_the_client(self):
        subnet = COMPOSE["networks"]["ic"]["ipam"]["config"][0]["subnet"]
        self.assertEqual(SERVICES["mavi"]["environment"]["FORWARDED_ALLOW_IPS"], subnet)

    def test_containers_open_to_the_network_have_no_extra_rights(self):
        for name in ("mavi", "yesil", "caddy"):
            with self.subTest(name):
                self.assertTrue(SERVICES[name]["read_only"])
                self.assertEqual(SERVICES[name]["cap_drop"], ["ALL"])

    def test_the_service_never_gets_the_owner_password(self):
        self.assertNotRegex(str(SERVICES["mavi"]), "SAHIP|YONETICI")
        self.assertIn("nutriscan_okur", SERVICES["mavi"]["environment"]["NUTRISCAN_PRODUCTS_DSN"])

    def test_requests_are_not_logged(self):
        self.assertIn("--no-access-log", SERVICES["mavi"]["command"])
        self.assertIn("exclude http.log.error", CADDYFILE)
        # A "log" block inside a site turns the access log on; only the global "log default" is allowed.
        self.assertEqual(re.findall(r"^\s*log\b.*", CADDYFILE, re.M), ["\tlog default {"])

    def test_images_are_pinned(self):
        for name in ("caddy", "veritabani"):
            self.assertRegex(SERVICES[name]["image"], r":\d+\.\d+(\.\d+)?-alpine$")

    def test_example_settings_hold_names_only(self):
        lines = (FOLDER / ".env.example").read_text(encoding="utf-8").splitlines()
        self.assertEqual([line for line in lines if line and not line.startswith("#") and not line.endswith("=")], [])

    def test_nothing_is_published_by_merging(self):
        # PyYAML reads the key "on" as True.
        self.assertEqual(list(WORKFLOWS["imaj.yml"][True]), ["workflow_dispatch"])
        pushers = [name for name, w in WORKFLOWS.items() if (w.get("permissions") or {}).get("packages") == "write"]
        self.assertEqual(pushers, ["imaj.yml"])


if __name__ == "__main__":
    unittest.main()
