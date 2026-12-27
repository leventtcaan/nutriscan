"""data/uret_sozluk.py: the OFF taxonomies define some concepts in two blocks; the table keeps one row per concept."""
import collections
import csv
import importlib.util
import pathlib
import unittest

from nutriscan.matching import Dictionary

DATA = pathlib.Path(__file__).resolve().parents[1] / "data"


def load_builder():
    spec = importlib.util.spec_from_file_location("uret_sozluk", DATA / "uret_sozluk.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class MergeTest(unittest.TestCase):
    def test_parents_are_united_and_filled_cells_are_kept(self):
        rows = [["en:x", "katki_sinifi", "", "X", "", "Q1", "en:a", "S1"], ["en:y", "gida_kavrami", "", "y", "", "", "", "S2"],
                ["en:x", "gida_kavrami", "iks", "x", "", "", "en:b|en:a", "S2"]]
        self.assertEqual(load_builder().birlestir(rows), [
            ["en:x", "katki_sinifi", "iks", "X", "", "Q1", "en:a|en:b", "S1 + S2"],
            ["en:y", "gida_kavrami", "", "y", "", "", "", "S2"]])


    def test_team_concepts_survive_a_new_import(self):
        import tempfile
        with tempfile.TemporaryDirectory() as folder:
            path = pathlib.Path(folder) / "kavram.csv"
            path.write_text("kavram_id,tur,ad_tr,ad_en,e_kodu,wikidata,ust_kavramlar,kaynak\nen:x,t,,x,,,,OFF a\nekip:y,t,y,,,,,ekip\n",
                            encoding="utf-8")
            self.assertEqual([row[0] for row in load_builder().ekip_kavramlari(path)], ["ekip:y"])


class ConceptTableTest(unittest.TestCase):
    def test_every_concept_has_one_row(self):
        with (DATA / "sozluk" / "kavram.csv").open(encoding="utf-8", newline="") as file:
            count = collections.Counter(row["kavram_id"] for row in csv.DictReader(file))
        self.assertEqual([concept for concept, rows in count.items() if rows > 1], [])

    def test_merged_concepts_keep_the_parents_of_both_rows(self):
        parents = {c: set(row["parents"]) for c, row in Dictionary().concepts.items()}
        self.assertEqual(parents["en:whole-wheat-kernels"], {"en:wheat-grain", "en:whole-wheat"})
        self.assertEqual(parents["en:pak-choi"], {"en:cabbage", "en:chinese-cabbage"})
        self.assertEqual(Dictionary().name("en:chinese-cabbage"), "çin lahanası")


if __name__ == "__main__":
    unittest.main()
