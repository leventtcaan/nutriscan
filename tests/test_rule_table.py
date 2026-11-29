"""The engine reads the new rule table (#16, 04-veri-modeli §3): muaf, bantlar, bagimlilik columns, three passes.

Pass 1: rows without dependencies (defaults excluded). Pass 2: rows with dependencies, which fire only if none of their
prerequisites fired in pass 1. Pass 3: defaults (`varsayilan`), which fire only if no other row of the condition fired
("Durumun başka hiçbir satırı tetiklenmedi", 04 §3). A default's `bagimlilik` lists what it must not run without (D1).
"""
import csv
import pathlib
import shutil
import tempfile
import unittest
from unittest import mock

from nutriscan import config
from nutriscan.matching import Dictionary
from nutriscan.pipeline import analyze
from nutriscan.rules import active_rules, load_rules
from rule_fixture import FIXTURE_RULES, copy_data_with_fixture, fixture_rules

D = Dictionary()
RULES = fixture_rules()   # fixed test table; the product table is checked by test_kb_validate


def results(text, conditions, rules=RULES, nutrition=None):
    return analyze(text, nutrition or {"sekerler_g_100": None, "tuz_g_100": None}, False, conditions, dictionary=D,
                   rules=rules, include_drafts=True).results


def fired(result):
    return [r["kural_id"] for r in result["kurallar"]]


class TableTest(unittest.TestCase):
    def test_default_table_is_the_new_format(self):
        product = load_rules(include_drafts=True)
        self.assertEqual(config.rules_path().name, "kurallar.csv")
        self.assertGreater(len(product), 0)
        self.assertTrue({"muaf", "bantlar", "bagimlilik", "kaynak_id", "durum_satir"} <= set(product[0]))
        # The fixture keeps the product table's schema: compare raw CSV headers (load_rules may add kaynak_baslik).
        headers = []
        for path in (config.rules_path(), FIXTURE_RULES):
            with open(path, encoding="utf-8", newline="") as f:
                headers.append(next(csv.reader(f)))
        self.assertEqual(headers[0], headers[1])


class PassesTest(unittest.TestCase):
    def test_gluten_free_claim_without_gluten_is_no_issue_found(self):
        # CEL-03 (pass 2) fires; CEL-04 (default, pass 3) must not, although its bagimlilik lists only CEL-01|CEL-02.
        res = results("İçindekiler: mısır unu, tuz. Glutensiz.", ["colyak"])["colyak"]
        self.assertEqual((res["sonuc"], fired(res)), ("Engel bulunmadı", ["CEL-03"]))

    def test_claim_is_ignored_when_gluten_is_present(self):
        res = results("İçindekiler: buğday unu, tuz. Glutensiz.", ["colyak"])["colyak"]
        self.assertEqual((res["sonuc"], fired(res)), ("Uygun değil", ["CEL-01"]))

    def test_default_fires_when_nothing_else_did(self):
        res = results("İçindekiler: mısır unu, tuz.", ["colyak"])["colyak"]
        self.assertEqual((res["sonuc"], fired(res)), ("Dikkat", ["CEL-04"]))

    def test_row_order_does_not_change_the_result(self):
        cases = [("İçindekiler: mısır unu, tuz. Glutensiz.", ["colyak"], None),
                 # two rows of one pass fire together (CKD-01 amount, CKD-02 phosphate): reasons in a fixed order too
                 ("İçindekiler: tuz, E338.", ["kronik_bobrek"], {"sekerler_g_100": None, "tuz_g_100": 1.0})]
        for text, conditions, nutrition in cases:
            with self.subTest(text=text):
                forward = results(text, conditions, RULES, nutrition)
                self.assertEqual(results(text, conditions, list(reversed(RULES)), nutrition), forward)
        self.assertEqual(fired(forward["kronik_bobrek"]), ["CKD-01", "CKD-02"])

    def test_draft_prerequisite_drops_the_dependent_row(self):
        reviewed = {"durum_satir": "etkin", "kontrol_eden_1": "Ayşe", "kontrol_eden_2": "Mehmet", "kontrol_tarihi": "2026-11-28"}
        rows = [{**r, **reviewed} if r["kural_id"] == "LAK-02" else r for r in RULES]
        self.assertEqual([r["kural_id"] for r in active_rules(rows)], [])


class ColumnsTest(unittest.TestCase):
    def test_exemption_column(self):
        res = results("İçindekiler: wheat glucose syrup (buğday), şeker.", ["colyak"])["colyak"]
        self.assertNotIn("CEL-01", fired(res))

    def test_band_column_and_liquid_basis(self):
        solid = analyze("İçindekiler: şeker, su.", {"sekerler_g_100": 3, "tuz_g_100": None}, False, ["diyabet"],
                        dictionary=D, rules=RULES, include_drafts=True).results["diyabet"]
        liquid = analyze("İçindekiler: şeker, su.", {"sekerler_g_100": 3, "tuz_g_100": None}, True, ["diyabet"],
                         dictionary=D, rules=RULES, include_drafts=True).results["diyabet"]
        self.assertEqual((solid["sonuc"], liquid["sonuc"]), ("Engel bulunmadı", "Dikkat"))

    def test_reason_carries_description_and_source(self):
        reason = results("İçindekiler: buğday unu.", ["colyak"])["colyak"]["kurallar"][0]
        row = next(r for r in RULES if r["kural_id"] == "CEL-01")
        self.assertTrue(reason["neden"].startswith(row["aciklama_tr"]))
        self.assertEqual(reason["kaynak"], row.get("kaynak_baslik") or row["kaynak_id"])

    def test_source_id_is_shown_when_there_is_no_sources_file(self):
        root = pathlib.Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, root)
        copy_data_with_fixture(root, config.data_dir())
        (root / "data" / "kaynaklar.csv").unlink(missing_ok=True)
        with mock.patch.dict("os.environ", {"NUTRISCAN_DATA_DIR": str(root / "data")}):
            rows = load_rules(include_drafts=True)
        reason = results("İçindekiler: buğday unu.", ["colyak"], rows)["colyak"]["kurallar"][0]
        self.assertEqual(reason["kaynak"], "eu-1169-2011")

    def test_claim_rule_with_empty_target_never_fires(self):
        rows = [{**r, "hedef": ""} if r["kural_id"] == "CEL-03" else r for r in RULES]
        res = results("İçindekiler: mısır unu, tuz.", ["colyak"], rows)["colyak"]
        self.assertEqual((res["sonuc"], fired(res)), ("Dikkat", ["CEL-04"]))

    def test_source_title_comes_from_the_sources_file_when_present(self):
        root = pathlib.Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, root)
        copy_data_with_fixture(root, config.data_dir())
        with open(root / "data" / "kaynaklar.csv", "w", encoding="utf-8", newline="") as f:
            w = csv.writer(f)
            w.writerow(["kaynak_id", "baslik", "url", "surum_tarihi", "lisans", "lisans_durumu", "alinan_alanlar", "tur", "kontrol_eden"])
            w.writerow(["eu-1169-2011", "Reg. (EU) No 1169/2011", "", "2026-10-22", "kamu", "dogrulandi", "", "mevzuat", ""])
        with mock.patch.dict("os.environ", {"NUTRISCAN_DATA_DIR": str(root / "data")}):
            rows = load_rules(include_drafts=True)
        reason = results("İçindekiler: buğday unu.", ["colyak"], rows)["colyak"]["kurallar"][0]
        self.assertEqual(reason["kaynak"], "Reg. (EU) No 1169/2011")


class AmountReasonTest(unittest.TestCase):
    """The amount reason is read by people (07 §11): Turkish decimals, the limit that was crossed, the salt it came from.
    Comparisons still use the raw value (D7); only the text changes."""

    def reason(self, condition, nutrition, liquid=False):
        result = analyze("İçindekiler: şeker, su.", {"sekerler_g_100": None, "tuz_g_100": None, **nutrition}, liquid,
                         [condition], dictionary=D, rules=RULES, include_drafts=True).results[condition]
        return next(r["neden"] for r in result["kurallar"] if r["kural_id"] != "-")

    def test_sodium_from_salt_shows_the_salt_and_turkish_decimals(self):
        self.assertEqual(self.reason("kronik_bobrek", {"tuz_g_100": 0.3}),
                         "tuz 0,3 g → sodyum 0,12 g / 100 g (≤ 0,12 g)")

    def test_value_above_every_band_names_the_limit_it_crossed(self):
        self.assertEqual(self.reason("diyabet", {"sekerler_g_100": 48}), "şekerler 48 g / 100 g (5 g sınırının üstünde)")

    def test_liquid_basis_uses_the_liquid_limit(self):
        self.assertEqual(self.reason("diyabet", {"sekerler_g_100": 3}, liquid=True),
                         "şekerler 3 g / 100 ml (2,5 g sınırının üstünde)")

    def test_declared_sodium_is_shown_without_a_salt_step(self):
        self.assertEqual(self.reason("hipertansiyon", {"sodyum_g_100": 0.016, "tuz_g_100": 1.0}, liquid=True),
                         "sodyum 0,016 g / 100 ml (≤ 0,04 g)")

    def test_very_small_amount_is_written_without_an_exponent(self):
        # "{:.10g}" alone gives "1e-05": not a Turkish decimal, and the explanation guard would read it as 1 and 05.
        self.assertEqual(self.reason("hipertansiyon", {"sodyum_g_100": 0.00001}), "sodyum 0,00001 g / 100 g (≤ 0,04 g)")

    def test_float_noise_is_dropped_from_the_display_only(self):
        # 1.4 / 2.5 is 0.5599999999999999 in binary: the text says 0,56; the comparison still sees the raw value.
        self.assertEqual(self.reason("hipertansiyon", {"tuz_g_100": 1.4}),
                         "tuz 1,4 g → sodyum 0,56 g / 100 g (0,12 g sınırının üstünde)")


class SourceUrlTest(unittest.TestCase):
    """The catalog's url column reaches the rule row, so the API can link the source (openapi Source.url)."""

    def load(self, url):
        root = pathlib.Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, root)
        copy_data_with_fixture(root, config.data_dir())
        with open(root / "data" / "kaynaklar.csv", "w", encoding="utf-8", newline="") as f:
            w = csv.writer(f)
            w.writerow(["kaynak_id", "baslik", "url", "surum_tarihi", "lisans", "lisans_durumu", "alinan_alanlar", "tur", "kontrol_eden"])
            w.writerow(["eu-1169-2011", "Reg. (EU) No 1169/2011", url, "2026-10-22", "kamu", "dogrulandi", "", "mevzuat", ""])
        with mock.patch.dict("os.environ", {"NUTRISCAN_DATA_DIR": str(root / "data")}):
            rows = load_rules(include_drafts=True)
        return next(r for r in rows if r["kural_id"] == "CEL-01")

    def test_catalog_url_is_carried_to_the_row(self):
        url = "https://eur-lex.europa.eu/eli/reg/2011/1169/oj/eng"
        self.assertEqual(self.load(url).get("kaynak_url"), url)

    def test_a_value_that_is_not_one_web_address_is_left_out(self):
        # The catalog's url cell is free text: a note ("…csv; upstream …"), an empty cell or a non-web scheme is not a
        # link the app may open (format: uri), so the row carries no url rather than a broken one.
        for value in ("", "https://a.example/x.csv; upstream https://b.example", "ftp://a.example/x", "eur-lex.europa.eu", "https:///no-host",
                      "javascript:alert(1)", "https://[bad", "https://a.example:99999/", "https://user:pw@a.example/",
                      "https://a.example/\x01x", 'https://a.example/"x', "http://a.example/<x>", "http://a.example/ü"):
            with self.subTest(value=value):
                self.assertNotIn("kaynak_url", self.load(value))


if __name__ == "__main__":
    unittest.main()
