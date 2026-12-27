"""Two independent label files: agreement, what goes to one person, and the reference (eval/kod/labels.py)."""
import pathlib
import tempfile
import unittest

from eval.kod import decision_page, labels

ROOT = pathlib.Path(__file__).resolve().parents[1]
PHOTOS = [{"id": i, "paket": i, "kume": "off", "dosya": f"{i}.jpg", "sha256": "0"} for i in ("f1", "f2", "f3")]


def answer(text="Buğday unu,\nsüt tozu, tuz.", coeliac="Uygun değil", lactose="Dikkat", **more):
    return {"uygunluk": "girer", "metin": text, "zor": False, "laktozsuz": False, **more,
            "durumlar": {"colyak": {"sonuc": coeliac, "kelime": ""}, "laktoz_intoleransi": {"sonuc": lactose, "kelime": ""}}}


def file(who, **answers):
    return {"etiketleyen": who, "cevaplar": {"f1": answer(), "f2": answer("Mısır, tuz.", "Doğrulanamadı", "Doğrulanamadı"),
                                             "f3": {"uygunluk": "gida_degil"}, **answers}}


def compare(**second):
    return labels.compare(file("Claude"), file("Codex", **second), PHOTOS)


class PhotoListTest(unittest.TestCase):
    def test_a_file_is_a_package_and_so_is_a_folder(self):
        with tempfile.TemporaryDirectory() as folder:
            folder = pathlib.Path(folder)
            (folder / "p01").mkdir()
            for name in ("869.jpg", "p01/a.jpg", "p01/b.JPG", "not.txt"):
                (folder / name).write_bytes(name.encode())
            photos = labels.list_folder(folder, "saha")
        self.assertEqual([(p["id"], p["paket"]) for p in photos], [("869", "869"), ("p01-a", "p01"), ("p01-b", "p01")])

    def test_a_heic_photo_is_refused_not_skipped(self):
        with tempfile.TemporaryDirectory() as folder:
            (pathlib.Path(folder) / "1.HEIC").write_bytes(b"x")
            with self.assertRaisesRegex(ValueError, "HEIC"):
                labels.list_folder(folder, "saha")


class CompareTest(unittest.TestCase):
    def test_agreement_becomes_the_reference(self):
        reference = labels.reference(compare())
        self.assertEqual(reference["f1"]["satirlar"], ["Buğday unu,", "süt tozu, tuz."])
        self.assertEqual(reference["f1"]["durumlar"], {"colyak": {"sonuc": "Uygun değil", "yol": "uyum"},
                                                       "laktoz_intoleransi": {"sonuc": "Dikkat", "yol": "uyum"}})
        self.assertEqual(reference["f3"], {"uygunluk": "gida_degil"})
        self.assertEqual(labels.questions(compare()), ([], 0))

    def test_kappa_before_any_decision(self):
        agreement = compare(f2=answer("Mısır, tuz.", "Dikkat", "Doğrulanamadı"))["uyum"]["durumlar"]
        self.assertEqual((agreement["colyak"]["n"], agreement["colyak"]["ayni"]), (2, 1))
        self.assertAlmostEqual(agreement["colyak"]["kappa"], 1 / 3)
        self.assertEqual(agreement["laktoz_intoleransi"]["kappa"], 1.0)
        same = {"f1": answer(), "f2": answer()}
        one_answer = labels.compare(file("Claude", **same), file("Codex", **same), PHOTOS)["uyum"]["durumlar"]["colyak"]
        self.assertIsNone(one_answer["kappa"])

    def test_a_disputed_outcome_is_not_measured_until_someone_decides(self):
        record = compare(f1=answer(coeliac="Dikkat"))
        self.assertNotIn("colyak", labels.reference(record)["f1"]["durumlar"])
        [question], left = labels.questions(record)
        self.assertEqual((question["anahtar"], question["a"], question["b"], left), ("f1|colyak", "Uygun değil", "Dikkat", 0))
        decided = labels.reference(record, {"f1|colyak": "Dikkat"})
        self.assertEqual(decided["f1"]["durumlar"]["colyak"], {"sonuc": "Dikkat", "yol": "kisi"})
        self.assertNotIn("colyak", labels.reference(record, {"f1|colyak": None})["f1"]["durumlar"])      # "neither"

    def test_a_disputed_photo_is_left_out_whole(self):
        record = compare(f1={"uygunluk": "okunmuyor"})
        self.assertEqual(labels.reference(record)["f1"], {"uygunluk": "uyusmadi"})
        self.assertEqual([q["anahtar"] for q in labels.questions(record)[0]], ["f1|uygunluk"])
        self.assertEqual(labels.reference(record, {"f1|uygunluk": "okunmuyor"})["f1"], {"uygunluk": "okunmuyor"})
        # Only one labeller wrote a text and outcomes: a "yes" cannot make them agreed.
        self.assertEqual(labels.reference(record, {"f1|uygunluk": "girer"})["f1"], {"uygunluk": "uyusmadi"})

    def test_a_line_with_a_disputed_word_is_not_a_reference_line(self):
        record = compare(f1=answer("Buğday unu,\nsit tozu, tuz."))
        self.assertEqual(labels.reference(record)["f1"]["satirlar"], ["Buğday unu,"])
        [question], _ = labels.questions(record)
        self.assertEqual((question["tur"], question["a"], question["b"]), ("kelime", "süt", "sit"))
        self.assertEqual(labels.reference(record, {question["anahtar"]: "süt"})["f1"]["satirlar"], ["Buğday unu,", "süt tozu, tuz."])

    def test_a_person_may_decide_that_nothing_is_printed_there(self):
        record = compare(f1=answer("Buğday unu,\nsüt tozu, tuz. gluten"))
        [question], _ = labels.questions(record)
        self.assertEqual(question["a"], "")
        self.assertEqual(labels.reference(record, {question["anahtar"]: ""})["f1"]["satirlar"], ["Buğday unu,", "süt tozu, tuz."])

    def test_punctuation_capitals_and_line_breaks_are_not_disputes(self):
        self.assertEqual(labels.reference(compare(f1=answer("BUĞDAY UNU süt tozu; tuz")))["f1"]["satirlar"], ["Buğday unu,", "süt tozu, tuz."])

    def test_a_harmless_word_is_not_asked_but_its_line_stays_out(self):
        record = compare(f1=answer("Buğday unu,\nsüt tozu, tus."))
        self.assertEqual(labels.questions(record), ([], 0))
        self.assertEqual(labels.reference(record)["f1"]["satirlar"], ["Buğday unu,"])

    def test_at_most_fifteen_questions_the_heaviest_first(self):
        photos = [{**PHOTOS[0], "id": f"p{i:02d}"} for i in range(20)]
        a = {"etiketleyen": "A", "cevaplar": {p["id"]: answer() for p in photos}}
        b = {"etiketleyen": "B", "cevaplar": {p["id"]: answer("Buğday unu,\nsit tozu, tuz.") for p in photos}}
        b["cevaplar"]["p19"] = {"uygunluk": "liste_yok"}
        b["cevaplar"]["p18"] = answer(coeliac="Dikkat")
        asked, left = labels.questions(labels.compare(a, b, photos))
        self.assertEqual((len(asked), left), (15, 5))
        self.assertEqual([q["anahtar"] for q in asked[:2]], ["p19|uygunluk", "p18|colyak"])

    def test_lactose_free_products_are_not_scored_for_lactose(self):
        self.assertNotIn("laktoz_intoleransi", labels.reference(compare(f1=answer(laktozsuz=True)))["f1"]["durumlar"])

    def test_unusable_files_are_refused(self):
        with self.assertRaisesRegex(ValueError, "f2"):
            compare(f2={})
        with self.assertRaisesRegex(ValueError, "Güvenli"):
            compare(f1=answer(coeliac="Güvenli"))
        with self.assertRaisesRegex(ValueError, "metin"):
            compare(f1=answer(" "))
        with self.assertRaisesRegex(ValueError, "aynı"):
            labels.compare(file("Codex"), file("codex"), PHOTOS)


class DecisionPageTest(unittest.TestCase):
    def test_the_page_stands_alone_and_escapes_what_was_read(self):
        question = {"anahtar": "f1|kelime|3", "tur": "kelime", "foto": "f1", "a": "</script><b>süt", "b": "sit", "cevre": "x"}
        page = decision_page.html([question], {"f1|kelime|3": "data:image/jpeg;base64,AAAA"})
        self.assertNotIn("</script><b>", page)
        self.assertNotIn("http", page)
        self.assertIn("f1|kelime|3", page)
