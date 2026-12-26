"""Disagreements between two readers and whether they reach the outcome (eval/kod/compare_readers.py)."""
import unittest

from eval.kod import compare_readers as cr


class DifferenceTest(unittest.TestCase):
    def kinds(self, a, b):
        return [d[0] for d in cr.differences(a, b)]

    def test_each_kind_of_difference(self):
        for a, b, kind in (("yağ, tuz", "yag, tuz", "yalnız Türkçe harf"), ("süt tozu, tuz", "sit tozu, tuz", "harf hatası"),
                           ("süt tozu, tuz", "süttozu, tuz", "birleşen/bölünen kelime"), ("su, süt tozu, tuz", "su, tuz", "atlanan yazı"),
                           ("su, tuz", "su, tuz, şeker", "karışmış parça"), ("su tuz", "su bir tuz", "fazla yazı")):
            with self.subTest(kind):
                self.assertEqual(self.kinds(a, b)[0], kind)

    def test_a_line_break_alone_is_not_a_difference(self):
        self.assertEqual(self.kinds("süt\ntozu", "süt tozu"), [])

    def test_only_the_one_piece_is_exchanged(self):
        self.assertEqual([d[3] for d in cr.differences("süt,\nyağ, tuz", "sit,\nyag, tuz")], ["sit,\nyağ, tuz", "süt,\nyag, tuz"])


class FragileWordTest(unittest.TestCase):
    def test_a_warning_word_only_one_reader_read(self):
        found = cr.fragile_words(cr.Engine(), "şeker, yağsız süt tozu, tuz", "şeker, yaqxz xit tqzu, tuz")
        self.assertEqual([(row[0], row[2], row[3]) for row in found], [("yağsız süt tozu", "laktoz_intoleransi", "Dikkat")])
