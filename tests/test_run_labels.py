"""service/run_labels.py: the report comes from the path, dictionary and rules it says it used."""
import contextlib
import importlib.util
import io
import pathlib
import tempfile
import unittest

from draft_fixture import draft_spelling

SCRIPT = pathlib.Path(__file__).resolve().parents[1] / "service" / "run_labels.py"
spec = importlib.util.spec_from_file_location("run_labels", SCRIPT)
run_labels = importlib.util.module_from_spec(spec)
spec.loader.exec_module(run_labels)


class RunLabelsTest(unittest.TestCase):
    def report(self, ingredients, **options):
        with tempfile.TemporaryDirectory() as folder:
            source, target = pathlib.Path(folder) / "e.csv", pathlib.Path(folder) / "r.md"
            source.write_text(f'urun,sivi,icindekiler\nX,hayir,"{ingredients}"\n', encoding="utf-8")
            with contextlib.redirect_stdout(io.StringIO()):
                run_labels.main(source, target, **options)
            return target.read_text(encoding="utf-8")

    def test_the_product_report_leaves_draft_spellings_out(self):
        draft = draft_spelling()
        self.assertIn("**tanınmayan: 1**", self.report(f"Su, {draft}."))
        self.assertIn("**tanınmayan: 0**", self.report(f"Su, {draft}.", include_drafts=True))

    def test_a_chance_foreign_name_is_not_read(self):
        self.assertIn("**tanınmayan: 1**", self.report("Su, lait."))

    def test_a_name_of_two_concepts_is_counted(self):
        self.assertIn("birden çok kavrama uyan: 1", self.report("Su, fıstık ezmesi.", include_drafts=True))


if __name__ == "__main__":
    unittest.main()
