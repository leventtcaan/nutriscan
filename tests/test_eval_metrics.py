"""Evaluation metrics on synthetic data (#31, docs/tasarim/09-degerlendirme-protokolu.md §4–§5)."""
import unittest

from eval.kod import metrics, stats
from eval.kod.metrics import MatchItem


def item(i, gold_status, gold=None, accepted=None, candidates=()):
    return MatchItem(id=f"x{i}", gold_status=gold_status, gold_concept=gold, accepted_concept=accepted,
                     candidates=list(candidates))


# 10 items: 6 matched in gold, 3 not in the taxonomy, 1 ambiguous (excluded)
ITEMS = [
    item(1, "eslesti", "en:wheat", "en:wheat", ["en:wheat"]),            # correct accept
    item(2, "eslesti", "en:milk", "en:milk", ["en:milk"]),               # correct accept
    item(3, "eslesti", "en:salt", "en:sugar", ["en:sugar", "en:salt"]),  # wrong accept (false acceptance)
    item(4, "eslesti", "en:rye", None, ["en:barley", "en:rye"]),         # abstained
    item(5, "eslesti", "en:oat", None, []),                              # abstained
    item(6, "eslesti", "en:egg", "en:egg", ["en:egg"]),                  # correct accept
    item(7, "taksonomide_yok", None, None, ["en:x"]),                    # correct abstain
    item(8, "taksonomide_yok", None, "en:soy", ["en:soy"]),              # false acceptance
    item(9, "taksonomide_yok", None, None, []),                          # correct abstain
    item(10, "belirsiz", None, "en:corn", ["en:corn"]),                  # excluded
]


class MatchingReportTest(unittest.TestCase):
    def setUp(self):
        self.r = metrics.matching_report(ITEMS)

    def test_counts(self):
        self.assertEqual((self.r["n"], self.r["excluded_ambiguous"]), (9, 1))

    def test_metric_definitions(self):
        expected = {"top1_accuracy": (5, 9),            # x1, x2, x6 accepted right; x7, x9 abstained right
                    "coverage": (5, 9),                 # x1, x2, x3, x6, x8 accepted
                    "precision_among_accepted": (3, 5),
                    "false_acceptance": (2, 9),         # x3 wrong concept, x8 accepted though not in taxonomy
                    "abstention": (4, 9),               # x4, x5, x7, x9
                    "recall_at_5": (5, 9)}              # gold in top 5: x1, x2, x3, x4, x6
        for name, (k, n) in expected.items():
            with self.subTest(metric=name):
                m = self.r[name]
                self.assertEqual((m["k"], m["n"]), (k, n))
                self.assertAlmostEqual(m["value"], k / n)
                self.assertEqual(m["ci"], stats.wilson(k, n))

    def test_recall_looks_at_the_first_five_candidates_only(self):
        late = [item(1, "eslesti", "en:salt", None, ["a", "b", "c", "d", "e", "en:salt"])]
        self.assertEqual(metrics.matching_report(late)["recall_at_5"]["k"], 0)

    def test_inconsistent_gold_record_is_an_error(self):
        # taksonomide_yok has no gold concept (abstaining is the only right answer); eslesti must name one.
        for bad in (item(1, "taksonomide_yok", "en:salt", "en:salt"), item(2, "eslesti", None, "en:salt")):
            with self.subTest(item=bad.id), self.assertRaises(ValueError):
                metrics.matching_report([bad])

    def test_unknown_gold_status_is_an_error(self):
        with self.assertRaises(ValueError):
            metrics.matching_report([item(1, "belki")])


class ComparisonTest(unittest.TestCase):
    def test_paired_comparison_of_two_methods(self):
        a = [item(i, "eslesti", "c", "c" if i < 4 else None) for i in range(10)]      # A right on 0..3
        b = [item(i, "eslesti", "c", "c" if i < 9 else "wrong") for i in range(10)]   # B right on 0..8, wrong on 9
        c = metrics.compare(a, b, delta=0.10)
        self.assertEqual(c["table"], {"both": 4, "only_a": 0, "only_b": 5, "neither": 1})
        self.assertEqual(c["mcnemar_p"], stats.mcnemar_exact(0, 5))
        # false acceptance: A 0/10, B 1/10 (x9) → difference B − A = 0.1 with Newcombe's paired interval
        self.assertAlmostEqual(c["false_acceptance_difference"]["value"], 0.1)
        self.assertEqual(c["false_acceptance_difference"]["ci"], stats.paired_difference_ci(0, 1, 0, 9))
        self.assertEqual(c["h2_supported"], c["false_acceptance_difference"]["ci"][1] < 0.10)

    def test_items_must_pair_up(self):
        with self.assertRaises(ValueError):
            metrics.compare([item(1, "eslesti", "c", "c")], [item(2, "eslesti", "c", "c")], delta=0.1)

    def test_duplicate_ids_are_rejected(self):
        a = [item(1, "eslesti", "c", "c"), item(1, "eslesti", "c", None)]
        with self.assertRaises(ValueError):
            metrics.compare(a, [item(1, "eslesti", "c", "c")], delta=0.1)

    def test_both_methods_must_use_the_same_gold(self):
        with self.assertRaises(ValueError):
            metrics.compare([item(1, "eslesti", "en:salt", "en:salt")], [item(1, "taksonomide_yok", None, "en:salt")], delta=0.1)

    def test_delta_is_required(self):
        # Ö-09: Δ is fixed in the pre-registration before the test runs; there is no default.
        with self.assertRaises(TypeError):
            metrics.compare(ITEMS, ITEMS)


class ScenarioReportTest(unittest.TestCase):
    # 09 §5 as written: missed warning = expected Uygun değil/Dikkat and the system is lighter; unnecessary warning =
    # the system is heavier than expected (Doğrulanamadı included: it is heavier than Engel bulunmadı); unverified rate
    # is counted separately as well.
    CASES = [("Uygun değil", "Dikkat"),               # missed
             ("Dikkat", "Engel bulunmadı"),           # missed
             ("Dikkat", "Dikkat"),                    # exact
             ("Engel bulunmadı", "Dikkat"),           # unnecessary
             ("Dikkat", "Uygun değil"),               # unnecessary
             ("Engel bulunmadı", "Doğrulanamadı"),    # unnecessary (heavier) and unverified
             ("Doğrulanamadı", "Doğrulanamadı")]      # exact, unverified

    def test_rule_exam_metrics(self):
        r = metrics.scenario_report([{"expected": e, "actual": a} for e, a in self.CASES])
        self.assertEqual(r["n"], 7)
        for name, k in (("missed_warning", 2), ("unnecessary_warning", 3), ("unverified", 2), ("exact_match", 2)):
            with self.subTest(metric=name):
                self.assertEqual((r[name]["k"], r[name]["n"]), (k, 7))
        self.assertEqual(r["missed_warning"]["ci"], stats.wilson(2, 7))

    def test_unknown_label_is_an_error(self):
        with self.assertRaises(ValueError):
            metrics.scenario_report([{"expected": "Güvenli", "actual": "Dikkat"}])


if __name__ == "__main__":
    unittest.main()
