"""data/sozluk_kapsam.py: the measurement part stays unseen, and both parts are fixed for good."""
import contextlib
import importlib.util
import io
import json
import pathlib
import sys
import tempfile
import unittest

from draft_fixture import draft_spelling

SCRIPT = pathlib.Path(__file__).resolve().parents[1] / "data" / "sozluk_kapsam.py"
spec = importlib.util.spec_from_file_location("sozluk_kapsam", SCRIPT)
coverage = importlib.util.module_from_spec(spec)
sys.modules["sozluk_kapsam"] = coverage       # the worker processes look the function up by module name
spec.loader.exec_module(coverage)


class CoverageTest(unittest.TestCase):
    def file(self, rows):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        path = pathlib.Path(folder.name) / "products.jsonl"
        path.write_text("\n".join(json.dumps(row, ensure_ascii=False) for row in rows), encoding="utf-8")
        return path

    def test_same_list_counts_once_and_other_languages_are_left_out(self):
        texts = coverage.read_texts(self.file([{"ingredients_text_tr": "Su, şeker."}, {"ingredients_text": "SU, ŞEKER"},
                                               {"ingredients_text": "water, sugar, salt"}, {"ingredients_text_tr": ""}]))
        self.assertEqual(list(texts), ["su, şeker"])

    def test_cosmetics_and_lists_marked_as_another_language_are_left_out(self):
        texts = coverage.read_texts(self.file([{"ingredients_text": "aqua, tuz, su", "ingredients_lang": "tr"},
                                               {"ingredients_text": "su, tuz", "ingredients_lang": "en"},
                                               {"ingredients_text": "su, un", "ingredients_lang": "tr"}]))
        self.assertEqual(list(texts), ["su, un"])

    def test_about_thirty_percent_is_set_aside_and_the_choice_is_stable(self):
        chosen = [n for n in range(3000) if coverage.in_measurement_part(f"su, tuz, {n}")]
        self.assertTrue(0.27 < len(chosen) / 3000 < 0.33)
        self.assertEqual(chosen[:3], [n for n in range(chosen[2] + 1) if coverage.in_measurement_part(f"su, tuz, {n}")])

    def test_a_label_is_read_expression_by_expression(self):
        self.assertEqual(coverage.read_label("Su, şeker, zxqv (tuz), %5. Süt içerebilir."), (4, ["zxqv"]))

    def test_a_label_is_read_as_the_service_reads_it(self):
        # A single French word on a Turkish label is chance; the service leaves it unread, and so must the count.
        self.assertEqual(coverage.read_label("Su, şeker, lait."), (2, ["lait"]))

    def test_draft_spellings_can_be_left_out_and_the_output_says_which_dictionary_was_used(self):
        draft = draft_spelling()
        self.assertEqual(coverage.read_label(f"Su, {draft}."), (2, []))
        self.assertEqual(coverage.read_label(f"Su, {draft}.", include_drafts=False), (1, [draft]))
        for argv, said in (([], "taslak satırlar dahil"), (["--onayli"], "yalnız onaylı satırlar")):
            output = io.StringIO()
            with contextlib.redirect_stdout(output):
                coverage.main([str(self.file([])), *argv])
            self.assertIn(said, output.getvalue())

    def test_the_measurement_part_never_prints_an_expression(self):
        path = self.file([{"ingredients_text_tr": f"su, tuz, zxqv{n}"} for n in range(40)])
        for argv, shown in (([str(path)], True), ([str(path), "--olcum"], False)):
            output = io.StringIO()
            with contextlib.redirect_stdout(output):
                sys.path.insert(0, str(SCRIPT.parent))
                self.addCleanup(sys.path.remove, str(SCRIPT.parent))
                coverage.main(argv)
            self.assertEqual("zxqv" in output.getvalue(), shown)


if __name__ == "__main__":
    unittest.main()
