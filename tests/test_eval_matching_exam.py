"""Matching-exam infrastructure (#33, docs/tasarim/09-degerlendirme-protokolu.md §2–§4): annotator agreement,
stratified dev/test split with frozen hashes, and running a method over labelled mentions."""
import contextlib
import io
import json
import pathlib
import tempfile
import unittest

from eval.kod import __main__ as cli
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

    def test_empty_concept_id_equals_none(self):
        records = [record(1, "x", a1=("taksonomide_yok", ""), a2=("taksonomide_yok", None))]
        self.assertEqual(agreement.annotation_report(records)["disagreements"], [])

    def test_missing_annotator_names_the_record(self):
        broken = record(1, "x")
        del broken["annotator_2"]
        with self.assertRaisesRegex(ValueError, "s-0001"):
            agreement.annotation_report([broken])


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
            hashes = splits.write(pathlib.Path(d), dev, test, seed=7)
            self.assertEqual(splits.load(pathlib.Path(d) / "test.jsonl", hashes["test"]), test)
            (pathlib.Path(d) / "test.jsonl").write_text("{}\n", encoding="utf-8")
            with self.assertRaises(ValueError):
                splits.load(pathlib.Path(d) / "test.jsonl", hashes["test"])

    def test_duplicate_ids_are_rejected(self):
        with self.assertRaisesRegex(ValueError, "s-0001"):
            splits.build([record(1, "a"), record(1, "b")], seed=1)

    def test_saha_record_without_stratum_is_rejected(self):
        broken = record(1, "a")
        del broken["stratum"]
        with self.assertRaisesRegex(ValueError, "s-0001"):
            splits.build([broken], seed=1)

    def test_dev_count_rounds_half_up(self):
        rows = [record(i, f"x{i}") for i in range(5)]           # 5 * 0.5 = 2.5 -> 3 (not banker's 2)
        dev, _ = splits.build(rows, seed=1, dev_fraction=0.5)
        self.assertEqual(len(dev), 3)

    def test_seed_is_stored_with_the_hashes(self):
        with tempfile.TemporaryDirectory() as d:
            dev, test = splits.build(self.records(), seed=7)
            splits.write(pathlib.Path(d), dev, test, seed=7)
            stored = json.loads((pathlib.Path(d) / "hashes.json").read_text(encoding="utf-8"))
            self.assertEqual(stored["seed"], 7)

    def test_test_split_must_be_all_field_labelled(self):
        with tempfile.TemporaryDirectory() as d:
            dev, _ = splits.build(self.records(), seed=7)
            hashes = splits.write(pathlib.Path(d), dev, dev, seed=7)     # dev holds the "on:" pilot rows
            with self.assertRaises(ValueError):
                splits.load(pathlib.Path(d) / "test.jsonl", hashes["test"], split="test")
            self.assertTrue(splits.load(pathlib.Path(d) / "dev.jsonl", hashes["dev"], split="dev"))


class CliTest(unittest.TestCase):
    def frozen(self, d):
        dev, test = splits.build([record(i, "tuz") for i in range(10)], seed=7)
        return splits.write(pathlib.Path(d), dev, test, seed=7)

    def run_cli(self, *argv):
        with contextlib.redirect_stderr(io.StringIO()) as err, contextlib.redirect_stdout(io.StringIO()):
            try:
                cli.main(list(argv))
            except SystemExit as exit_:
                return exit_.code, err.getvalue()
        return 0, err.getvalue()

    def test_test_split_requires_the_preregistered_hash(self):
        with tempfile.TemporaryDirectory() as d:
            hashes = self.frozen(d)
            base = ("run", "--method", "A", "--split", "test", "--splits-dir", d, "--out", d + "/out")
            self.assertNotEqual(self.run_cli(*base)[0], 0)                          # no --expect-sha256
            with self.assertRaises(ValueError):                                      # wrong pre-registered hash
                self.run_cli(*base, "--expect-sha256", "0" * 64)
            self.assertEqual(self.run_cli(*base, "--expect-sha256", hashes["test"])[0], 0)

    def test_method_b_is_a_clean_error(self):
        with tempfile.TemporaryDirectory() as d:
            self.frozen(d)
            code, err = self.run_cli("run", "--method", "B", "--split", "dev", "--splits-dir", d)
            self.assertEqual(code, 2)
            self.assertIn("Qdrant", err)

    def test_agreement_skips_blank_lines(self):
        with tempfile.TemporaryDirectory() as d:
            path = pathlib.Path(d) / "a.jsonl"
            path.write_text(json.dumps(record(1, "x")) + "\n\n  \n" + json.dumps(record(2, "y")) + "\n", encoding="utf-8")
            self.assertEqual(self.run_cli("agreement", str(path))[0], 0)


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

    def test_record_with_two_top_level_mentions_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "s-0001"):
            matching_run.run([record(1, "tuz, şeker")], matching_run.dictionary_method())

    def test_single_mention_with_children_is_kept(self):
        items = matching_run.run([record(1, "glikoz şurubu (buğday)", gold=("eslesti", "en:glucose-syrup"))],
                                 matching_run.dictionary_method())
        self.assertEqual(len(items), 1)

    def test_candidates_are_five_distinct_concepts(self):
        class Fake:
            keys_all = [f"k{i}" for i in range(12)]
            index = {k: ("en:a" if i < 8 else f"en:c{i}",) for i, k in enumerate(keys_all)}
            def match(self, norm):
                return type("M", (), {"concept_id": None})()
        items = matching_run.run([record(1, "k0")], matching_run.dictionary_method(Fake()))
        self.assertEqual(len(items[0].candidates), 5)
        self.assertEqual(len(set(items[0].candidates)), 5)

    def test_descriptive_note_uses_the_scored_n(self):
        records = [record(i, "tuz", gold=("belirsiz", None)) for i in range(40)] + [record(99, "tuz")]
        with tempfile.TemporaryDirectory() as d:
            out = matching_run.write_report(pathlib.Path(d), "A", "dev", records, matching_run.dictionary_method(), "h")
            self.assertIn("yalnız betimsel", out.with_suffix(".md").read_text(encoding="utf-8"))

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
