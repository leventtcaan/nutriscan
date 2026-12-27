"""The store text fits Apple's limits and makes no health claim (AGENTS.md red line 2)."""
import pathlib
import re
import unittest

FOLDER = pathlib.Path(__file__).resolve().parents[1] / "docs/yayin"
TEXT = (FOLDER / "magaza-metni.md").read_text(encoding="utf-8")
LIMITS = {"Ad": 30, "Alt başlık": 30, "Tanıtım metni": 170, "Açıklama": 4000}
# The same stems as app/src/i18n/forbidden.ts, and words that promise a health effect.
FORBIDDEN = re.compile(r"(?<!\w)(güvenli|zararlı|tetikl|tedavi|önl|teşhis|sağlıklı|iyileş|garanti)", re.I)


def block(title):
    return re.search(rf"^## {re.escape(title)}\n```text\n(.*?)\n```", TEXT, re.M | re.S).group(1)


class StoreTextTest(unittest.TestCase):
    def test_lengths(self):
        for title, limit in LIMITS.items():
            with self.subTest(title):
                self.assertLessEqual(len(block(title)), limit)

    def test_keywords(self):
        words = block("Anahtar kelimeler")
        self.assertLessEqual(len(words.encode("utf-8")), 100)          # Apple counts bytes; "ş" is two
        self.assertNotIn(", ", words)
        self.assertTrue(all(len(word) > 2 for word in words.split(",")))

    def test_no_health_claim(self):
        for title in [*LIMITS, "Anahtar kelimeler"]:
            with self.subTest(title):
                self.assertEqual(FORBIDDEN.findall(block(title)), [])

    def test_legal_drafts_say_so(self):
        for name in ("gizlilik-politikasi.md", "kullanim-kosullari.md"):
            with self.subTest(name):
                self.assertTrue((FOLDER / name).read_text(encoding="utf-8").startswith("> **TASLAK. Hukukçu bakmadı.**"))


if __name__ == "__main__":
    unittest.main()
