"""Matching-exam infrastructure (#33, docs/tasarim/09-degerlendirme-protokolu.md §2–§4): annotator agreement,
stratified dev/test split with frozen hashes, and running a method over labelled mentions."""
import json
import pathlib
import tempfile
import unittest

from eval.kod import agreement, matching_run, splits
from eval.kod.metrics import MatchItem


def record(i, raw, stratum="tr_ad", source="saha:antalya-01", a1=("eslesti", "en:salt"), a2=("eslesti", "en:salt"),
           gold=("eslesti", "en:salt")):
    return {"id": f"s-{i:04d}", "raw": raw, "label_source": source, "stratum": stratum,
            "annotator_1": {"status": a1[0], "concept_id": a1[1], "note": ""},
            "annotator_2": {"status": a2[0], "concept_id": a2[1], "note": ""},
            "gold": {"status": gold[0], "concept_id": gold[1], "resolution": "uyum"}}


class AgreementTest(unittest.TestCase):
    def test_kappa_from_its_definition(self):
        # 50 items: both yes 20, both no 15, only A yes 5, only B yes 10.
        # p_o = 35/50 = 0.7; p_e = 0.5*0.6 + 0.5*0.4 = 0.5; kappa = (0.7 - 0.5) / (1 - 0.5) = 0.4.
        pairs = [("y", "y")] * 20 + [("n", "n")] * 15 + [("y", "n")] * 5 + [("n", "y")] * 10
        self.assertAlmostEqual(agreement.cohen_kappa(pairs), 0.4)

    def test_perfect_agreement_and_single_category(self):
        self.assertEqual(agreement.cohen_kappa([("a", "a"), ("b", "b")]), 1.0)
        self.assertEqual(agreement.cohen_kappa([("a", "a"), ("a", "a")]), 1.0)   # p_e = 1: defined as full agreement

    def test_labels_combine_status_and_concept(self):
        # 09 §3: kappa over the combined (status, concept_id) label, uncorrected.
        records = [record(1, "tuz"), record(2, "şeker", a1=("eslesti", "en:sugar"), a2=("eslesti", "en:glucose"),
                                            gold=("eslesti", "en:sugar"))]
        report = agreement.annotation_report(records)
        self.assertEqual(report["n"], 2)
        self.assertEqual(report["disagreements"], ["s-0002"])
        self.assertAlmostEqual(report["kappa"], agreement.cohen_kappa([(("eslesti", "en:salt"), ("eslesti", "en:salt")),
                                                                        (("eslesti", "en:sugar"), ("eslesti", "en:glucose"))]))
        self.assertEqual(report["meets_target"], report["kappa"] >= 0.80)


class SplitTest(unittest.TestCase):
    def records(self):
        rows = [record(i, f"x{i}", stratum=("tr_ad" if i % 2 else "e_kodu")) for i in range(40)]
        rows += [record(100 + i, f"off{i}", source="on:off-07") for i in range(5)]       # pilot study: dev only
        return rows

    def test_stratified_30_70_with_a_fixed_seed(self):
        dev, test = splits.build(self.records(), seed=7)
        self.assertEqual(splits.build(self.records(), seed=7), (dev, test))        # reproducible
        self.assertNotEqual(splits.build(self.records(), seed=8)[1], test)
        for stratum in ("tr_ad", "e_kodu"):
            n_test = sum(r["stratum"] == stratum for r in test)
            self.assertEqual(n_test, 14)                                            # 70 % of 20, per stratum
        self.assertEqual(len(dev) + len(test), 45)

    def test_pilot_study_never_enters_the_test_split(self):
        _, test = splits.build(self.records(), seed=7)
        self.assertFalse([r for r in test if not r["label_source"].startswith("saha:")])

    def test_written_split_is_frozen_by_its_hash(self):
        with tempfile.TemporaryDirectory() as d:
            dev, test = splits.build(self.records(), seed=7)
            hashes = splits.write(pathlib.Path(d), dev, test)
            self.assertEqual(splits.load(pathlib.Path(d) / "test.jsonl", hashes["test"]), test)
            (pathlib.Path(d) / "test.jsonl").write_text("{}\n", encoding="utf-8")
            with self.assertRaises(ValueError):
                splits.load(pathlib.Path(d) / "test.jsonl", hashes["test"])


class MethodARunTest(unittest.TestCase):
    """Method A = the dictionary matcher (C4) the product uses; B (semantic) plugs into the same runner later."""

    def test_items_from_gold_records(self):
        records = [record(1, "tuz", gold=("eslesti", "en:salt")),
                   record(2, "qxzvjwq", gold=("taksonomide_yok", None)),
                   record(3, "buğday unu", gold=("eslesti", "en:wheat-flour")),
                   record(4, "belki", gold=("belirsiz", None))]
        items = matching_run.run(records, matching_run.dictionary_method())
        self.assertEqual([i.id for i in items], ["s-0001", "s-0002", "s-0003", "s-0004"])
        self.assertIsInstance(items[0], MatchItem)
        self.assertEqual((items[0].accepted_concept, items[0].gold_status), ("en:salt", "eslesti"))
        self.assertIsNone(items[1].accepted_concept)                                 # unknown → abstained
        self.assertEqual(items[2].accepted_concept, "en:wheat-flour")
        self.assertIn("en:wheat-flour", items[2].candidates[:5])

    def test_fuzzy_candidates_feed_recall_at_5(self):
        items = matching_run.run([record(1, "bugday unuu", gold=("eslesti", "en:wheat-flour"))], matching_run.dictionary_method())
        self.assertLessEqual(len(items[0].candidates), 5)
        self.assertIn("en:wheat-flour", items[0].candidates)

    def test_report_file(self):
        records = [record(1, "tuz"), record(2, "qxzvjwq", gold=("taksonomide_yok", None))]
        with tempfile.TemporaryDirectory() as d:
            out = matching_run.write_report(pathlib.Path(d), "A", "dev", records, matching_run.dictionary_method(),
                                            split_hash="abc123")
            data = json.loads(out.with_suffix(".json").read_text(encoding="utf-8"))
            self.assertEqual((data["method"], data["split"], data["split_sha256"]), ("A", "dev", "abc123"))
            self.assertEqual(data["metrics"]["n"], 2)
            self.assertIn("versions", data)
            self.assertTrue(out.with_suffix(".md").read_text(encoding="utf-8").startswith("# "))


if __name__ == "__main__":
    unittest.main()
