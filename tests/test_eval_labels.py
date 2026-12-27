"""Photo list, two blind label files, agreement and the reference (eval/kod/labels.py)."""
import copy
import hashlib
import json
import pathlib
import tempfile
import unittest

from eval.kod import labels

ROOT = pathlib.Path(__file__).resolve().parents[1]
PHOTOS = [{"id": i, "paket": i, "kume": "gelistirme", "dosya": f"{i}.jpg", "sha256": "0"} for i in ("f1", "f2", "f3")]


def answer(text="Buğday unu, süt tozu.", coeliac="Uygun değil", lactose="Dikkat", hard=False):
    return {"uygunluk": "girer", "metin": text, "zor": hard, "not": "",
            "durumlar": {"colyak": {"sonuc": coeliac, "kelime": "buğday unu"},
                         "laktoz_intoleransi": {"sonuc": lactose, "kelime": "süt tozu"}}}


def label_file(name, **answers):
    return {"surum": 1, "etiketleyen": name, "liste": labels.list_hash(PHOTOS),
            "cevaplar": {"f1": answer(), "f2": answer("Mısır, tuz.", "Doğrulanamadı", "Doğrulanamadı"),
                         "f3": {"uygunluk": "gida_degil"}, **answers}}


class PhotoListTest(unittest.TestCase):
    def test_every_listed_photo_is_the_file_it_says(self):
        photos = labels.load_photos()
        self.assertEqual(len({p["id"] for p in photos}), len(photos))
        for photo in photos:
            with self.subTest(photo["id"]):
                self.assertEqual(hashlib.sha256((ROOT / photo["dosya"]).read_bytes()).hexdigest(), photo["sha256"])
                self.assertIn(photo["kume"], labels.SETS)

    def test_the_page_carries_the_hash_of_the_list(self):
        self.assertIn(f'window.LISTE = "{labels.list_hash(labels.load_photos())}"', labels.PHOTO_LIST.read_text(encoding="utf-8"))

    def test_a_folder_per_package_is_added_as_field_photos(self):
        with tempfile.TemporaryDirectory(dir=ROOT) as folder:
            package = pathlib.Path(folder) / "p01"
            package.mkdir()
            for name in ("a.jpg", "b.JPG", "not.txt"):
                (package / name).write_bytes(name.encode())
            added = labels.add_photos(PHOTOS, folder)[len(PHOTOS):]
        self.assertEqual([(p["id"], p["paket"], p["kume"]) for p in added], [("p01-a", "p01", "saha"), ("p01-b", "p01", "saha")])

    def test_an_iphone_heic_photo_is_refused_not_skipped(self):
        with tempfile.TemporaryDirectory(dir=ROOT) as folder:
            (pathlib.Path(folder) / "p01").mkdir()
            (pathlib.Path(folder) / "p01" / "1.HEIC").write_bytes(b"x")
            with self.assertRaisesRegex(ValueError, "HEIC"):
                labels.add_photos(PHOTOS, folder)


class CompareTest(unittest.TestCase):
    def compare(self, a, b):
        return labels.compare(a, b, PHOTOS)

    def test_full_agreement_needs_no_decision(self):
        record = self.compare(label_file("Bir"), label_file("İki"))
        self.assertEqual(labels.open_items(record), [])
        reference = labels.finalize(record)
        self.assertEqual(reference["fotolar"]["f1"]["metin"], "Buğday unu, süt tozu.")
        self.assertEqual(reference["fotolar"]["f1"]["durumlar"]["colyak"]["sonuc"], "Uygun değil")
        self.assertEqual(reference["fotolar"]["f3"], {"uygunluk": "gida_degil"})

    def test_kappa_is_taken_before_any_decision(self):
        record = self.compare(label_file("Bir"), label_file("İki", f2=answer("Mısır, tuz.", "Dikkat", "Doğrulanamadı")))
        before = record["uzlasma_oncesi"]["durumlar"]["colyak"]
        self.assertEqual((before["n"], before["ayni"]), (2, 1))
        self.assertAlmostEqual(before["kappa"], 1 / 3)
        self.assertEqual(record["uzlasma_oncesi"]["durumlar"]["laktoz_intoleransi"]["kappa"], 1.0)

    def test_kappa_is_undefined_when_only_one_answer_was_used(self):
        same = {"f1": answer(), "f2": answer()}
        record = self.compare(label_file("Bir", **same), label_file("İki", **same))
        self.assertIsNone(record["uzlasma_oncesi"]["durumlar"]["colyak"]["kappa"])

    def test_only_the_differing_words_are_asked(self):
        record = self.compare(label_file("Bir"), label_file("İki", f1=answer("Buğday unu,\nsut tozu.")))
        self.assertEqual(labels.open_items(record), ["f1 metin: 'süt' / 'sut'"])
        with self.assertRaisesRegex(ValueError, "f1 metin"):
            labels.finalize(record)
        part = next(p for p in record["fotolar"]["f1"]["metin"] if isinstance(p, dict))
        part["karar"] = "süt"
        self.assertEqual(labels.finalize(record)["fotolar"]["f1"]["metin"], "Buğday unu, süt tozu.")

    def test_a_difference_at_a_line_end_keeps_the_line_end(self):
        record = self.compare(label_file("Bir", f1=answer("Buğday unu,\nsüt tozu\ntuz")), label_file("İki", f1=answer("Buğday unu süt tozu\ntuz")))
        part = next(p for p in record["fotolar"]["f1"]["metin"] if isinstance(p, dict))
        part["karar"] = part["b"]
        self.assertEqual(labels.finalize(record)["fotolar"]["f1"]["metin"], "Buğday unu\nsüt tozu\ntuz")

    def test_a_different_outcome_needs_a_decision_and_a_reason(self):
        record = self.compare(label_file("Bir"), label_file("İki", f1=answer(coeliac="Dikkat")))
        entry = record["fotolar"]["f1"]["durumlar"]["colyak"]
        self.assertIsNone(entry["karar"])                    # neither answer may be preselected
        entry["karar"] = "Uygun değil"
        with self.assertRaisesRegex(ValueError, "gerekçe"):
            labels.finalize(record)
        entry["gerekce"] = "Buğday unu listede."
        self.assertEqual(labels.finalize(record)["fotolar"]["f1"]["durumlar"]["colyak"],
                         {"sonuc": "Uygun değil", "yol": "uzlasma", "gerekce": "Buğday unu listede."})

    def test_a_photo_that_is_ruled_out_asks_nothing_else(self):
        record = self.compare(label_file("Bir"), label_file("İki", f1={"uygunluk": "okunmuyor"}))
        self.assertEqual(labels.open_items(record), ["f1 uygunluk: 'girer' / 'okunmuyor'"])
        record["fotolar"]["f1"]["uygunluk"]["karar"] = "okunmuyor"
        self.assertEqual(labels.finalize(record)["fotolar"]["f1"], {"uygunluk": "okunmuyor"})
        record["fotolar"]["f1"]["uygunluk"]["karar"] = "girer"
        self.assertEqual(len(labels.open_items(record)), 3)          # the text and both conditions are now asked

    def test_hard_to_read_is_kept_when_either_person_said_so(self):
        record = self.compare(label_file("Bir"), label_file("İki", f1=answer(hard=True)))
        self.assertTrue(labels.finalize(record)["fotolar"]["f1"]["zor"])

    def test_optional_conditions_count_only_when_both_answered(self):
        with_sulphite = answer()
        with_sulphite["durumlar"]["sulfit_hassasiyeti"] = {"sonuc": "Doğrulanamadı", "kelime": ""}
        record = self.compare(label_file("Bir", f1=with_sulphite), label_file("İki"))
        self.assertNotIn("sulfit_hassasiyeti", record["fotolar"]["f1"]["durumlar"])

    def test_unusable_files_are_refused(self):
        good = label_file("Bir")
        missing, unknown, empty, no_answer, old = (label_file("İki") for _ in range(5))
        del missing["cevaplar"]["f2"]
        unknown["cevaplar"]["f1"]["durumlar"]["colyak"]["sonuc"] = "Güvenli"
        empty["cevaplar"]["f1"]["metin"] = "  "
        del no_answer["cevaplar"]["f1"]["durumlar"]["laktoz_intoleransi"]
        old["liste"] = "x"
        for bad, why in ((missing, "f2"), (unknown, "Güvenli"), (empty, "metin"), (no_answer, "laktoz"), (old, "liste"),
                         (label_file(" BİR "), "aynı kişi")):
            with self.subTest(why), self.assertRaisesRegex(ValueError, why):
                self.compare(copy.deepcopy(good), bad)


class PageTest(unittest.TestCase):
    """The pages must offer exactly the answers the scripts accept, and must never show a reading."""

    def test_answers_match_the_scripts(self):
        page = (ROOT / "eval/etiketleme/index.html").read_text(encoding="utf-8")
        for value in [*labels.ELIGIBILITY, *labels.metrics.SEVERITY, *labels.REQUIRED, *labels.OPTIONAL]:
            with self.subTest(value):
                self.assertIn(f"'{value}'", page)

    def test_the_labelling_page_knows_nothing_about_the_program(self):
        page = (ROOT / "eval/etiketleme/index.html").read_text(encoding="utf-8")
        photo_list = (ROOT / "eval/etiketleme/fotolar.js").read_text(encoding="utf-8")
        for trace in ("okumalar", "raporlar", "analyses", "http://", "https://"):
            self.assertNotIn(trace, page + photo_list)
        self.assertEqual({key for photo in labels.load_photos() for key in photo}, {"id", "dosya", "paket", "kume", "sha256"})
