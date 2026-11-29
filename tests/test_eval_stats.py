"""Statistics for the evaluation (#31, docs/tasarim/09-degerlendirme-protokolu.md §4). Standard library only.

Expected values are published worked examples, checked twice: against the paper's table and by an independent
computation (scipy.stats.binomtest for McNemar) when this suite was written.
- Wilson score interval: Newcombe RG. Two-sided confidence intervals for the single proportion: comparison of seven
  methods. Stat Med 1998;17(8):857-872, Table I, method 3.
- Paired difference, method 10: Newcombe RG. Improved confidence intervals for the difference between binomial
  proportions based on paired data. Stat Med 1998;17(22):2635-2650, Table III.
- Exact McNemar: Fagerland MW, Lydersen S, Laake P. BMC Med Res Methodol 2013;13:91 (b=1, c=7 → p=0.070); the exact
  value is 2·(C(8,0)+C(8,1))/2^8 = 18/256.
"""
import unittest

from eval.kod import stats


class WilsonTest(unittest.TestCase):
    def test_published_table(self):
        for x, n, lo, hi in [(81, 263, 0.2553, 0.3662), (15, 148, 0.0624, 0.1605), (0, 20, 0.0, 0.1611), (1, 29, 0.0061, 0.1718)]:
            with self.subTest(x=x, n=n):
                got = stats.wilson(x, n)
                self.assertAlmostEqual(got[0], lo, places=4)
                self.assertAlmostEqual(got[1], hi, places=4)

    def test_bounds_stay_inside_zero_and_one(self):
        self.assertEqual(stats.wilson(0, 5)[0], 0.0)
        self.assertAlmostEqual(stats.wilson(5, 5)[1], 1.0, places=12)

    def test_no_observations_is_an_error(self):
        with self.assertRaises(ValueError):
            stats.wilson(0, 0)


class McNemarTest(unittest.TestCase):
    def test_published_example(self):
        self.assertEqual(stats.mcnemar_exact(1, 7), 18 / 256)

    def test_symmetric_and_bounded(self):
        self.assertEqual(stats.mcnemar_exact(6, 16), stats.mcnemar_exact(16, 6))
        self.assertAlmostEqual(stats.mcnemar_exact(6, 16), 220112 / 4194304, places=12)
        self.assertEqual(stats.mcnemar_exact(10, 10), 1.0)
        self.assertEqual(stats.mcnemar_exact(0, 0), 1.0)


class PairedDifferenceTest(unittest.TestCase):
    def test_published_table_method_10(self):
        rows = [(36, 12, 2, 0, 0.0569, 0.3404), (20, 12, 2, 16, 0.0562, 0.3292), (18, 12, 2, 18, 0.0562, 0.3290),
                (36, 14, 0, 0, 0.1528, 0.4167), (35, 14, 0, 1, 0.1461, 0.4175), (18, 14, 0, 18, 0.1441, 0.3963)]
        for e, f, g, h, lo, hi in rows:
            with self.subTest(table=(e, f, g, h)):
                got = stats.paired_difference_ci(e, f, g, h)
                self.assertAlmostEqual(got[0], lo, places=4)
                self.assertAlmostEqual(got[1], hi, places=4)

    def test_swapping_the_two_measures_negates_the_interval(self):
        lo, hi = stats.paired_difference_ci(20, 12, 2, 16)
        lo2, hi2 = stats.paired_difference_ci(20, 2, 12, 16)
        self.assertAlmostEqual(lo2, -hi, places=12)
        self.assertAlmostEqual(hi2, -lo, places=12)

    def test_interval_contains_the_estimate(self):
        lo, hi = stats.paired_difference_ci(10, 5, 2, 20)
        self.assertLess(lo, (5 - 2) / 37)
        self.assertGreater(hi, (5 - 2) / 37)
