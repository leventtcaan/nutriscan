"""Letter error rate, skipped lines and package-level ratios (eval/kod/reading.py)."""
import random
import unittest

from eval.kod import reading


def slow_distance(a, b, anywhere=False):
    row = [0] * (len(b) + 1) if anywhere else list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        new = [i]
        for j, y in enumerate(b, 1):
            new.append(min(row[j] + 1, new[j - 1] + 1, row[j - 1] + (x != y)))
        row = new
    return min(row) if anywhere else row[-1]


class DistanceTest(unittest.TestCase):
    def test_same_as_the_textbook_table(self):
        rng = random.Random(1)
        for _ in range(400):
            a = "".join(rng.choices("abcı", k=rng.randint(0, 80)))
            b = "".join(rng.choices("abcı", k=rng.randint(0, 90)))
            self.assertEqual(reading.distance(a, b), slow_distance(a, b), (a, b))
            self.assertEqual(reading.distance(a, b, anywhere=True), slow_distance(a, b, anywhere=True), (a, b))


class LetterErrorTest(unittest.TestCase):
    def test_counts_edits_over_the_reference_length(self):
        self.assertEqual(reading.letter_errors("Süt tozu", "Sut tozu"), (1, 8))

    def test_line_breaks_spacing_and_the_heading_are_not_errors(self):
        self.assertEqual(reading.letter_errors("İçindekiler: süt\ntozu", "süt  tozu"), (0, 8))

    def test_turkish_letters_can_be_set_aside(self):
        self.assertEqual(reading.letter_errors("Buğday Işık şeker", "Bugday Isik seker")[0], 4)
        self.assertEqual(reading.letter_errors("Buğday Işık şeker", "Bugday Isik seker", folded=True)[0], 0)

    def test_a_decomposed_letter_is_the_same_letter(self):
        self.assertEqual(reading.letter_errors("süt", "su\u0308t"), (0, 3))


class SkippedLineTest(unittest.TestCase):
    GOLD = "Buğday unu, şeker, bitkisel yağ,\nyağsız süt tozu, kakao tozu, tuz.\nEser miktarda fındık içerebilir."

    def test_a_missing_line_is_reported(self):
        read = "Bugday unu, seker, bitkisel yag,\nEser miktarda findik icerebilir."
        self.assertEqual(reading.skipped_lines(self.GOLD, read), ["yağsız süt tozu, kakao tozu, tuz."])

    def test_misread_letters_and_moved_lines_are_not_missing_lines(self):
        read = "Eser miktorda fındık içerebili\nBugday unu şeker, bitkise yağ\nyagsz süt tozu, kakao tzu, tuz"
        self.assertEqual(reading.skipped_lines(self.GOLD, read), [])

    def test_lines_too_short_to_judge_are_not_counted(self):
        self.assertEqual(reading.checked_lines("Buğday unu,\n%5\n\ntuz"), ["Buğday unu,", "tuz"])

    def test_nothing_read_skips_every_line(self):
        self.assertEqual(len(reading.skipped_lines(self.GOLD, "")), 3)


class PackageRatioTest(unittest.TestCase):
    def test_photos_of_one_package_are_added_up_before_the_interval(self):
        ratio = reading.package_ratio([("a", 1, 10), ("a", 3, 10), ("b", 0, 20)])
        self.assertEqual((ratio["k"], ratio["n"], ratio["packages"], ratio["value"]), (4, 40, 2, 0.1))
        low, high = ratio["ci"]
        self.assertAlmostEqual(low, 0.0)
        self.assertAlmostEqual(high, 0.2)

    def test_one_package_has_no_interval_and_none_has_no_value(self):
        self.assertIsNone(reading.package_ratio([("a", 1, 10), ("a", 0, 10)])["ci"])
        self.assertIsNone(reading.package_ratio([])["value"])

    def test_no_error_at_all_gets_no_interval(self):
        """Resampling zeros gives 0–0, which would read as certainty."""
        self.assertIsNone(reading.package_ratio([("a", 0, 10), ("b", 0, 10), ("c", 0, 10)])["ci"])

    def test_same_input_same_interval(self):
        rows = [(str(i), i, 30) for i in range(9)]
        self.assertEqual(reading.package_ratio(rows), reading.package_ratio(rows))
