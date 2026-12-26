"""End-to-end measurement on made-up references: missed and unnecessary warnings per package."""
import contextlib
import io
import json
import pathlib
import tempfile
import unittest

from eval.kod import __main__ as cli, end_to_end, label_server, labels
from nutriscan.matching import Dictionary
from rule_fixture import fixture_rules

DICTIONARY = Dictionary()
RULES = fixture_rules()
WHEAT, MAY, CLEAN = "Buğday unu, şeker, tuz.", "Mısır, tuz. Eser miktarda buğday içerebilir.", "Mısır, tuz. Glutensiz."


def photo(id, package=None, kume="gelistirme"):
    return {"id": id, "paket": package or id, "kume": kume, "dosya": f"{id}.jpg", "sha256": "0"}


def gold(text, coeliac):
    return {"uygunluk": "girer", "metin": text, "zor": False, "durumlar": {"colyak": {"sonuc": coeliac, "yol": "uyum"}}}


def label(text, complete=True):
    return {"tur": "label", "metin": text, "tam": complete}


def measure(photos, reference, **readers):
    readers = {name: {"okuyucu": name, "ortam": "yapay", "okumalar": readings} for name, readings in readers.items()}
    return end_to_end.measure({"fotolar": reference}, readers, photos, rules=RULES, dictionary=DICTIONARY)


class MeasureTest(unittest.TestCase):
    def reader(self, result, name="mac", kume="gelistirme"):
        return result["kumeler"][kume]["kaynaklar"][name]

    def outcomes(self, result, name="mac"):
        rates = self.reader(result, name)["durumlar"]["colyak"]
        return {key: (rates[key]["k"], rates[key]["n"]) for key in ("kacan_uyari", "gereksiz_uyari", "dogrulanamadi")}

    def test_a_warning_lost_in_reading_is_a_missed_warning(self):
        result = measure([photo("a"), photo("b")], {"a": gold(WHEAT, "Uygun değil"), "b": gold(CLEAN, "Engel bulunmadı")},
                         mac={"a": label("Bxxxxy zzu, şeker, tuz."), "b": label(CLEAN)})
        self.assertEqual(self.outcomes(result), {"kacan_uyari": (1, 1), "gereksiz_uyari": (0, 1), "dogrulanamadi": (0, 2)})
        self.assertEqual(self.outcomes(result, "insan metni")["kacan_uyari"], (0, 1))

    def test_a_lighter_warning_is_missed_too_and_a_heavier_one_is_unnecessary(self):
        result = measure([photo("a"), photo("b")], {"a": gold(WHEAT, "Uygun değil"), "b": gold(MAY, "Dikkat")},
                         mac={"a": label(MAY), "b": label(WHEAT)})
        self.assertEqual(self.outcomes(result), {"kacan_uyari": (1, 2), "gereksiz_uyari": (1, 1), "dogrulanamadi": (0, 2)})

    def test_a_missed_warning_shown_as_no_issue_is_counted_apart(self):
        result = measure([photo("a")], {"a": gold(WHEAT, "Uygun değil")}, mac={"a": label(CLEAN)})
        self.assertEqual(self.reader(result)["durumlar"]["colyak"]["sorun_yok_denen"]["k"], 1)

    def test_an_incomplete_reading_never_shows_no_issue(self):
        """The app does the same: app/src/features/results/outcomeExplanation.ts, withUnreadLines."""
        result = measure([photo("a")], {"a": gold(CLEAN, "Engel bulunmadı")}, mac={"a": label(CLEAN, complete=False)})
        self.assertEqual(self.reader(result)["vakalar"][0]["sistem"], "Doğrulanamadı")

    def test_photos_of_one_package_count_once(self):
        photos = [photo("a1", "a"), photo("a2", "a"), photo("b")]
        result = measure(photos, {p["id"]: gold(WHEAT, "Uygun değil") for p in photos},
                         mac={"a1": label("okunmadı"), "a2": label("okunmadı"), "b": label(WHEAT)})
        self.assertEqual(self.outcomes(result)["kacan_uyari"], (1, 2))

    def test_a_good_second_photo_does_not_erase_the_failure(self):
        photos = [photo("a1", "a"), photo("a2", "a")]
        result = measure(photos, {p["id"]: gold(WHEAT, "Uygun değil") for p in photos}, mac={"a1": label("okunmadı"), "a2": label(WHEAT)})
        self.assertEqual(self.outcomes(result)["kacan_uyari"], (1, 1))

    def test_a_photo_without_a_reading_is_not_a_failure(self):
        photos = [photo("a"), photo("b")]
        result = measure(photos, {p["id"]: gold(WHEAT, "Uygun değil") for p in photos}, ios={"a": label(WHEAT)})
        self.assertEqual(self.outcomes(result, "ios")["kacan_uyari"], (0, 1))
        self.assertEqual(self.reader(result, "ios")["okumasi_yok"], ["b"])

    def test_a_reader_that_found_no_list_missed_the_warning(self):
        result = measure([photo("a")], {"a": gold(WHEAT, "Uygun değil")}, mac={"a": {"tur": "no_ingredients"}})
        self.assertEqual(self.outcomes(result)["kacan_uyari"], (1, 1))
        reader = self.reader(result)
        self.assertEqual(reader["liste_bulunamadi"], ["a"])
        self.assertEqual(reader["harf_hatasi"]["value"], 1.0)

    def test_development_and_field_photos_are_never_mixed(self):
        photos = [photo("a"), photo("b", kume="saha")]
        result = measure(photos, {p["id"]: gold(WHEAT, "Uygun değil") for p in photos}, mac={"a": label(WHEAT), "b": label(WHEAT)})
        self.assertEqual({name: part["paket"] for name, part in result["kumeler"].items()}, {"gelistirme": 1, "saha": 1})

    def test_concepts_lost_in_reading(self):
        result = measure([photo("a")], {"a": gold(WHEAT, "Uygun değil")}, mac={"a": label("Buğday unu, tuz.")})
        self.assertEqual((self.reader(result)["kaybolan_kavram"]["k"], self.reader(result)["kaybolan_kavram"]["n"]), (1, 3))

    def test_excluded_photos_are_left_out(self):
        result = measure([photo("a"), photo("b")], {"a": gold(WHEAT, "Uygun değil"), "b": {"uygunluk": "gida_degil"}},
                         mac={"a": label(WHEAT), "b": label(WHEAT)})
        self.assertEqual(result["elenen"], {"gida_degil": 1})
        self.assertEqual(result["kumeler"]["gelistirme"]["paket"], 1)

    def test_the_report_shows_counts_and_the_development_warning(self):
        result = measure([photo("a")], {"a": gold(WHEAT, "Uygun değil")}, mac={"a": label(WHEAT)})
        text = end_to_end.markdown(result)
        self.assertIn("0/1", text)
        self.assertIn("genelleme iddiası taşımaz", text)


class CommandLineTest(unittest.TestCase):
    def run_cli(self, *args):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            cli.main([str(a) for a in args])
        return out.getvalue()

    def test_without_a_reference_no_number_is_printed(self):
        with tempfile.TemporaryDirectory() as folder:
            out = self.run_cli("measure", "--reference", pathlib.Path(folder) / "yok.json", "--out", folder)
            self.assertIn("henüz etiketlenmedi", out)
            self.assertNotRegex(out, r"\d+/\d+|%")
            self.assertEqual(list(pathlib.Path(folder).iterdir()), [])

    def test_from_two_label_files_to_a_report(self):
        photos = labels.load_photos()
        blank = {p["id"]: {"uygunluk": "liste_yok"} for p in photos}
        blank["resim_3"] = {"uygunluk": "girer", "metin": WHEAT, "zor": False, "not": "", "durumlar": {
            "colyak": {"sonuc": "Uygun değil", "kelime": "buğday"}, "laktoz_intoleransi": {"sonuc": "Doğrulanamadı", "kelime": ""}}}
        with tempfile.TemporaryDirectory() as folder:
            folder = pathlib.Path(folder)
            for name in ("Yapay A", "Yapay B"):
                (folder / f"{name}.json").write_text(json.dumps(
                    {"surum": 1, "etiketleyen": name, "liste": labels.list_hash(photos), "cevaplar": blank}), encoding="utf-8")
            self.run_cli("compare", folder / "Yapay A.json", folder / "Yapay B.json", "--out", folder / "uzlasma.json")
            self.run_cli("finalize", folder / "uzlasma.json", "--out", folder / "referans.json")
            out = self.run_cli("measure", "--reference", folder / "referans.json", "--include-drafts", "--out", folder / "rapor")
            report = pathlib.Path(out.strip().splitlines()[-1])
            self.assertIn("taslak", report.name)
            self.assertIn("resim_3", report.read_text(encoding="utf-8"))


class ServerTest(unittest.TestCase):
    def test_only_the_pages_and_the_listed_photos_are_served(self):
        allowed = label_server.allowed_paths(labels.load_photos())
        self.assertIn("/eval/etiketleme/index.html", allowed)
        self.assertIn("/app/experiments/resimler/resim_2.jpeg", allowed)
        for private in ("/.env", "/eval/okumalar/mac.json", "/eval/etiketleme/../../.env", "/"):
            self.assertNotIn(private, allowed)
