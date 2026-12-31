"""A team spelling that still waits for its two reviewers, found in today's data so that an approval breaks no test."""
import csv
import unittest

from nutriscan import config
from nutriscan.matching import Dictionary
from nutriscan.matching.lexical import is_reviewed
from nutriscan.text import normalize, split_label


def draft_spelling():
    """Read exactly with the draft rows and not at all without them."""
    reviewed, everything = Dictionary(include_drafts=False), Dictionary()
    with open(config.team_aliases_path(None), encoding="utf-8") as file:
        for row in csv.DictReader(file):
            norm = normalize(row["metin"])
            if (not is_reviewed(row) and reviewed.match(norm).method == "unknown" and everything.match(norm).method == "exact"
                    and [m.norm for m in split_label(f"su, {norm}")[0]] == ["su", norm]):
                return norm
    raise unittest.SkipTest("no draft spelling left")
