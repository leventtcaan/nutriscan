"""Packages whose list the dictionary was grown from are measured apart (eval/kod/leakage.py)."""
import json
import pathlib
import tempfile
import unittest

from eval.kod import leakage


class LeakageTest(unittest.TestCase):
    def test_only_the_development_part_counts_as_seen(self):
        texts = [f"Şeker, buğday unu, tuz, aroma {i}" for i in range(40)]
        rows = [{"barcode": f"00{i:03d}", "ingredients_text_tr": text, "ingredients_lang": "tr"} for i, text in enumerate(texts)]
        photos = [{"id": r["barcode"], "paket": r["barcode"], "kume": "off"} for r in rows] + [{"id": "x", "paket": "999999", "kume": "off"}]
        with tempfile.TemporaryDirectory() as folder:
            path = pathlib.Path(folder) / "p.jsonl"
            path.write_text("\n".join(map(json.dumps, rows)), encoding="utf-8")
            marked = {p["id"]: p["kume"] for p in leakage.split(photos, path)}
        for row, text in zip(rows, texts):
            held_out = leakage.in_measurement_part(leakage.normalize(text))
            self.assertEqual(marked[row["barcode"]], "off" if held_out else leakage.SEEN)
        self.assertEqual(len(set(marked.values())), 2)
        self.assertEqual(marked["x"], "off")
