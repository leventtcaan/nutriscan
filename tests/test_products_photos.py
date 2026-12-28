"""Downloading the words and the small front pictures of the packages (photo_source.py); no network."""
import gzip
import io
import json
import pathlib
import tempfile
import unittest

from nutriscan.products import photo_source
from nutriscan.products.off_source import front_of

CODE, PLACE = "8690504012345", "869/050/401/2345"


def recognised(text):
    return gzip.compress(json.dumps({"responses": [{"fullTextAnnotation": {"text": text}}]}).encode())


class FakeBucket:
    def __init__(self, files):
        self.files, self.asked = files, []

    def lines(self, path):
        return [f"data/{name}".encode() for name in [*self.files, "000/000/000/0001/1.jpg"]]

    def get(self, path):
        self.asked.append(path)
        return self.files.get(path)


class PhotoSourceTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = pathlib.Path(folder.name)

    def fetch(self, bucket, fronts):
        photo_source.fetch(self.folder, fronts, bucket, report=lambda _: None)
        return list(photo_source.records(self.folder))

    def test_a_short_barcode_is_padded_as_the_bucket_does(self):
        self.assertEqual(photo_source.folder_of(CODE), PLACE)
        self.assertEqual(photo_source.folder_of("86900012"), "000/008/690/0012")

    def test_only_words_and_the_front_are_downloaded_and_once(self):
        bucket = FakeBucket({f"{PLACE}/1.jpg": b"full", f"{PLACE}/1.400.jpg": b"not a picture", f"{PLACE}/1.json.gz": recognised("GOFRET"),
                             f"{PLACE}/2.400.jpg": b"back", f"{PLACE}/2.json.gz": recognised("İçindekiler: Süt")})
        self.assertEqual(self.fetch(bucket, {CODE: None, "8690504099999": 1}), [(CODE, ["GOFRET", "İçindekiler: Süt"], None)])
        self.assertEqual(sorted(bucket.asked), [f"{PLACE}/1.json.gz", f"{PLACE}/2.json.gz"])
        bucket.asked.clear()
        self.fetch(bucket, {CODE: None})
        self.assertEqual(bucket.asked, [])

    def test_a_broken_result_does_not_stop_the_run(self):
        whole = recognised("Süt")
        bucket = FakeBucket({f"{PLACE}/{i}.json.gz": body for i, body in enumerate([b"-", b"{", whole[:20], whole])})
        self.assertEqual(self.fetch(bucket, {CODE: None}), [(CODE, ["Süt"], None)])

    def test_the_front_is_small_and_says_nothing_about_the_photographer(self):
        try:
            from PIL import Image
        except ImportError:
            self.skipTest("the products-fetch extra is not installed")
        exif, out = Image.Exif(), io.BytesIO()
        exif[0x010F], exif[0x0112] = "Phone", 6                     # maker, and "turn it a quarter"
        Image.new("RGB", (400, 200), "red").save(out, "JPEG", exif=exif)
        bucket = FakeBucket({f"{PLACE}/3.400.jpg": out.getvalue(), f"{PLACE}/3.json.gz": recognised(""), f"{PLACE}/4.400.jpg": b"broken"})
        [(_, texts, front)] = self.fetch(bucket, {CODE: 3})
        self.assertEqual(texts, [])
        with Image.open(io.BytesIO(front)) as image:
            self.assertEqual((image.size, len(image.getexif())), ((160, 320), 0))
        self.assertIsNone(self.fetch(FakeBucket({"869/050/409/9999/4.400.jpg": b"broken"}), {"8690504099999": 4})[1][2])

    def test_the_turkish_front_comes_first(self):
        images = [{"key": "1", "imgid": None}, {"key": "front_en", "imgid": 1}, {"key": "front_tr", "imgid": 2}, {"key": "ingredients_tr", "imgid": 3}]
        self.assertEqual((front_of(images), front_of(images[:2]), front_of(images[:1]), front_of(None)), (2, 1, None, None))
