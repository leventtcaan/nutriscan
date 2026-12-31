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
from nutriscan import pipeline
from nutriscan.matching import Dictionary

METHOD_A = matching_run.DictionaryMethod(Dictionary())          # draft rows included: the tests need Turkish names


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
        # One label for everything: p_e = 1 and kappa is 0/0. Not 1.0: it shows no agreement beyond chance.
        self.assertIsNone(agreement.cohen_kappa([("a", "a"), ("a", "a")]))
        self.assertIsNone(agreement.annotation_report([record(1, "tuz"), record(2, "tuz")])["meets_target"])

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

    def test_the_same_expression_never_falls_on_both_sides(self):
        # Food labels repeat "şeker" and "Tuz": tuning on one copy and testing on the other would be leakage.
        rows = [record(i, f"{'X' if i % 3 else 'x'}{i // 4}") for i in range(80)]
        dev, test = splits.build(rows, seed=7)
        self.assertFalse({r["raw"].lower() for r in dev} & {r["raw"].lower() for r in test})
        self.assertEqual((len(dev), len(test)), (24, 56))                           # 30 % of the 20 expressions

    def test_one_expression_in_two_strata_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "s-0002"):
            splits.build([record(1, "E 330", stratum="e_kodu"), record(2, "e 330", stratum="tr_ad")], seed=1)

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
        items = matching_run.run(records, METHOD_A)
        self.assertEqual([i.id for i in items], ["s-0001", "s-0002", "s-0003", "s-0004"])
        self.assertIsInstance(items[0], MatchItem)
        self.assertEqual((items[0].accepted_concept, items[0].gold_status), ("en:salt", "eslesti"))
        self.assertIsNone(items[1].accepted_concept)                                 # unknown → abstained
        self.assertEqual(items[2].accepted_concept, "en:wheat-flour")
        self.assertIn("en:wheat-flour", items[2].candidates[:5])

    def test_fuzzy_candidates_feed_recall_at_5(self):
        items = matching_run.run([record(1, "bugday unuu", gold=("eslesti", "en:wheat-flour"))], METHOD_A)
        self.assertLessEqual(len(items[0].candidates), 5)
        self.assertIn("en:wheat-flour", items[0].candidates)

    def test_record_with_two_top_level_mentions_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "s-0001"):
            matching_run.run([record(1, "tuz, şeker")], METHOD_A)

    def test_single_mention_with_children_is_kept(self):
        # The named source makes the concept more specific (09 §3 uses this very example).
        items = matching_run.run([record(1, "glikoz şurubu (buğday)", gold=("eslesti", "en:wheat-glucose-syrup"))], METHOD_A)
        self.assertEqual([i.accepted_concept for i in items], ["en:wheat-glucose-syrup"])

    def test_the_answer_is_the_one_the_service_gives(self):
        dictionary = METHOD_A.dictionary
        for raw in ("glikoz şurubu (buğday)", "arpa şehriye", "süt içerebilir", "emülgatör: E471", "tuz", "qxzvjwq"):
            with self.subTest(raw):
                analysis = pipeline.analyze(f"Şeker, {raw}.", {}, False, [], dictionary=dictionary, rules=[])
                served = {x.concept_id for m, x in analysis.matched + analysis.may_matched if not m.parent and x.concept_id} - {"en:sugar"}
                self.assertEqual(METHOD_A(raw)[0], "|".join(served) or None)

    def test_an_expression_the_service_splits_is_answered_with_every_concept(self):
        # The service reads two foods here; one gold concept can then not be right, so it counts as a false acceptance.
        self.assertEqual(METHOD_A("tuz ve şeker")[0], "en:salt|en:sugar")

    def test_a_foreign_name_does_not_count_on_a_turkish_label(self):
        self.assertTrue(METHOD_A.dictionary.match("lait").concept_id)
        self.assertIsNone(METHOD_A("lait")[0])

    def test_an_ambiguous_name_puts_all_its_concepts_among_the_candidates(self):
        accepted, candidates = METHOD_A("fıstık ezmesi")                                # peanut butter or pistachio paste
        self.assertIsNone(accepted)
        self.assertLessEqual({"en:peanut-butter", "en:pistachio-paste"}, set(candidates))

    def test_candidates_are_five_distinct_concepts(self):
        _, candidates = METHOD_A("buğday")
        self.assertEqual(len(candidates), 5)
        self.assertEqual(len(set(candidates)), 5)

    def test_descriptive_note_uses_the_scored_n(self):
        records = [record(i, "tuz", gold=("belirsiz", None)) for i in range(40)] + [record(99, "tuz")]
        with tempfile.TemporaryDirectory() as d:
            out = matching_run.write_report(pathlib.Path(d), "A", "dev", records, METHOD_A, "h")
            self.assertIn("yalnız betimsel", out.with_suffix(".md").read_text(encoding="utf-8"))

    def test_report_file(self):
        records = [record(1, "tuz"), record(2, "qxzvjwq", gold=("taksonomide_yok", None))]
        with tempfile.TemporaryDirectory() as d:
            out = matching_run.write_report(pathlib.Path(d), "A", "dev", records, METHOD_A,
                                            split_hash="abc123")
            data = json.loads(out.with_suffix(".json").read_text(encoding="utf-8"))
            self.assertEqual((data["method"], data["split"], data["split_sha256"]), ("A", "dev", "abc123"))
            self.assertEqual(data["metrics"]["n"], 2)
            self.assertTrue(data["versions"]["kb"].endswith("+taslak"))
            self.assertIn("taslak", out.name)
            self.assertIn("taslak", out.with_suffix(".md").read_text(encoding="utf-8"))
            self.assertTrue(out.with_suffix(".md").read_text(encoding="utf-8").startswith("# "))

    def test_the_product_dictionary_is_the_default_and_the_report_says_so(self):
        with tempfile.TemporaryDirectory() as d:
            method = matching_run.DictionaryMethod()
            self.assertFalse(method.dictionary.include_drafts)
            out = matching_run.write_report(pathlib.Path(d), "A", "dev", [record(1, "tuz")], method, "h")
            self.assertNotIn("taslak", out.name)
            self.assertIn("yalnız iki kişinin onayladığı", out.with_suffix(".md").read_text(encoding="utf-8"))

    def test_repeated_expressions_are_counted_in_the_report(self):
        # The same words always get the same answer: 3 records of 2 different expressions are not 3 independent trials.
        with tempfile.TemporaryDirectory() as d:
            records = [record(1, "tuz"), record(2, "Tuz"), record(3, "şeker", gold=("eslesti", "en:sugar"))]
            out = matching_run.write_report(pathlib.Path(d), "A", "dev", records, METHOD_A, "h")
            self.assertEqual(json.loads(out.with_suffix(".json").read_text(encoding="utf-8"))["distinct_expressions"], 2)


if __name__ == "__main__":
    unittest.main()
