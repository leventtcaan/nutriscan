"""Static checks of the production setup. The setup itself is started in the "yayin" workflow."""
import pathlib
import re
import unittest

import yaml

ROOT = pathlib.Path(__file__).resolve().parents[1]
COMPOSE = yaml.safe_load((ROOT / "infra/yayin/docker-compose.yml").read_text(encoding="utf-8"))
CADDYFILE = (ROOT / "infra/yayin/caddy/Caddyfile").read_text(encoding="utf-8")


class ProductionTest(unittest.TestCase):
    def test_only_the_proxy_is_reachable(self):
        self.assertEqual([n for n, s in COMPOSE["services"].items() if "ports" in s], ["caddy"])

    def test_only_the_inner_network_may_name_the_client(self):
        subnet = COMPOSE["networks"]["ic"]["ipam"]["config"][0]["subnet"]
        self.assertEqual(COMPOSE["services"]["api"]["environment"]["FORWARDED_ALLOW_IPS"], subnet)

    def test_containers_have_no_extra_rights(self):
        for name, service in COMPOSE["services"].items():
            with self.subTest(name):
                self.assertTrue(service["read_only"])
                self.assertEqual(service["cap_drop"], ["ALL"])
                self.assertIn("mem_limit", service)

    def test_requests_are_not_logged(self):
        self.assertIn("--no-access-log", COMPOSE["services"]["api"]["command"])
        self.assertIn("exclude http.log.error", CADDYFILE)
        # A "log" block inside a site turns the access log on; only the global "log default" is allowed.
        self.assertEqual(re.findall(r"^\s*log\b.*", CADDYFILE, re.M), ["\tlog default {"])

    def test_proxy_image_is_pinned(self):
        self.assertRegex(COMPOSE["services"]["caddy"]["image"], r":\d+\.\d+\.\d+-alpine$")


if __name__ == "__main__":
    unittest.main()
