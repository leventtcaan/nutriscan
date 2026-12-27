"""One request cannot keep the service busy, and the rate limit sees the real client behind a proxy."""
import time
import unittest

from api_fixtures import DICTIONARY, DRAFT_ROWS, client, conditions_file

SECONDS = 15         # wide margin for a slow, busy machine; before the limits the worst inputs took 20 s to minutes


def post(c, text, **kwargs):
    return c.post("/v1/analyses", json={"ingredients_text": text, "conditions": ["colyak"]}, **kwargs)


class HostileTextTest(unittest.TestCase):
    def setUp(self):
        self.c, path = client(None)
        self.addCleanup(path.unlink)

    def assertRefusedQuickly(self, text):
        start = time.perf_counter()
        r = post(self.c, text)
        self.assertLess(time.perf_counter() - start, SECONDS)
        self.assertEqual(r.status_code, 422, r.text[:300])
        self.assertEqual(r.headers["content-type"], "application/problem+json")
        self.assertNotIn(text[:12], r.text)

    def test_long_digit_run(self):
        self.assertRefusedQuickly("1" * 8000)
        self.assertRefusedQuickly("٣" * 8000)             # \d also matches other scripts' digits

    def test_too_many_different_names(self):
        self.assertRefusedQuickly(",".join(f"xq{i:x}z" for i in range(1400))[:8000])

    def test_long_different_names(self):
        self.assertRefusedQuickly(",".join(f"bugdya unuu nisasta surubu{i:x}" for i in range(290))[:8000])

    def test_deep_nesting(self):
        for text in ("a(" * 3000 + ")" * 1900, "a:" * 4000, "içindekiler: " * 600):
            with self.subTest(text=text[:14]):
                self.assertRefusedQuickly(text)

    def test_repeated_words_are_read_once(self):
        start = time.perf_counter()
        for text in ("içerebilir " * 727, "a-\n" * 2666, "glutensiz, " * 727, "qwxz içerir. " * 615):
            with self.subTest(text=text[:14]):
                self.assertIn(post(self.c, text[:8000]).status_code, (200, 422))
        self.assertLess(time.perf_counter() - start, 4 * SECONDS)

    def test_a_long_real_list_is_still_read(self):
        names = [f"madde{i} özütü" for i in range(200)]       # the longest of our 83 real labels has 192 distinct names
        r = post(self.c, "İçindekiler: " + ", ".join(names) + ", barkod 8690504123456")
        self.assertEqual(r.status_code, 200, r.text[:300])


class ClientAddressTest(unittest.TestCase):
    """The deployment runs the proxy in the network given in FORWARDED_ALLOW_IPS; uvicorn applies this middleware."""

    def app(self, per_minute=1):
        from uvicorn.middleware.proxy_headers import ProxyHeadersMiddleware

        from nutriscan.api import create_app
        path = conditions_file()
        self.addCleanup(path.unlink)
        return ProxyHeadersMiddleware(
            create_app(rules=DRAFT_ROWS, conditions_path=path, dictionary=DICTIONARY, rate_limit_per_minute=per_minute),
            trusted_hosts="10.77.0.0/24")

    def codes(self, app, peer, forwarded):
        from fastapi.testclient import TestClient
        c = TestClient(app, client=(peer, 1234))
        return [post(c, "şeker", headers={"x-forwarded-for": value}).status_code for value in forwarded]

    def test_people_behind_the_proxy_have_separate_quotas(self):
        self.assertEqual(self.codes(self.app(), "10.77.0.2", ["198.51.100.1", "198.51.100.2", "198.51.100.1"]),
                         [200, 200, 429])

    def test_a_made_up_first_address_does_not_give_a_new_quota(self):
        self.assertEqual(self.codes(self.app(), "10.77.0.2", ["1.1.1.1, 198.51.100.1", "2.2.2.2, 198.51.100.1"]),
                         [200, 429])

    def test_the_header_is_ignored_when_the_sender_is_not_the_proxy(self):
        self.assertEqual(self.codes(self.app(), "203.0.113.9", ["1.1.1.1", "2.2.2.2"]), [200, 429])

    def test_one_ipv6_network_is_one_client(self):
        self.assertEqual(self.codes(self.app(), "10.77.0.2", ["2001:db8:1:2::1", "2001:db8:1:2:ffff::9", "2001:db8:1:3::1"]),
                         [200, 429, 200])


if __name__ == "__main__":
    unittest.main()
