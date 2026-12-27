"""How much of real Turkish ingredient lists does the dictionary read? (A2)

    PYTHONPATH=service python data/sozluk_kapsam.py <products.csv|.jsonl>             development part: rates + unread expressions
    PYTHONPATH=service python data/sozluk_kapsam.py <products.csv|.jsonl> --olcum     measurement part (30 %): rates only

The product file stays outside the repository. Every label belongs to one part for good: the part comes from a hash of its
normalised text, so two products with the same list never fall on both sides. The measurement part never prints an
expression, because a dictionary written after looking at it would measure itself (data leakage).
"""
import argparse
import collections
import csv
import functools
import hashlib
import json
import pathlib
import re
import sys
from concurrent.futures import ProcessPoolExecutor

from nutriscan.matching import Dictionary
from nutriscan.pipeline import match_all
from nutriscan.text import normalize, split_label

MEASUREMENT_PERCENT = 30
_FIELDS = ("ingredients_text_tr", "icindekiler", "ingredients_text")
# Common words that Turkish ingredient lists use and other languages on the same packages do not.
_TURKISH = re.compile(r"\b(?:su|şeker|tuz|un|unu|yağı|yağ|süt|tozu|içerir|içerebilir|emülgatör|düzenleyici|aroma|nişastası|asit)\b")


# Open Food Facts also lists cosmetics; their INCI names are not food.
_COSMETIC = re.compile(r"\b(?:aqua|parfum|glycol|paraben|laureth|dimethicone|betaine|phenoxyethanol|tocopheryl)\b")


def read_texts(path):
    """The Turkish ingredient lists of foods, one per distinct normalised text."""
    path = pathlib.Path(path)
    with path.open(encoding="utf-8", newline="") as file:
        rows = map(json.loads, filter(str.strip, file)) if path.suffix == ".jsonl" else csv.DictReader(file)
        texts = {}
        for row in rows:
            if row.get("ingredients_lang", "tr") != "tr":
                continue
            text = next((row[field] for field in _FIELDS if (row.get(field) or "").strip()), "")
            norm = normalize(text)
            if not _COSMETIC.search(norm) and len(set(_TURKISH.findall(norm))) >= 2:
                texts.setdefault(norm, text)
    return texts


def in_measurement_part(norm):
    return int(hashlib.sha256(norm.encode("utf-8")).hexdigest(), 16) % 100 < MEASUREMENT_PERCENT


class _Remembering(Dictionary):
    """The same expression occurs on many labels; it is matched once."""
    def __init__(self):
        super().__init__()
        self.match = functools.cache(super().match)


@functools.cache
def _dictionary():
    return _Remembering()


def read_label(text):
    """(read, unread expressions) of one label. Split leftovers such as a lone number count on neither side."""
    mentions, may, _ = split_label(text)
    read, unread = 0, []
    for mention, match in match_all(_dictionary(), mentions) + match_all(_dictionary(), may):
        if match.method == "noise":
            continue
        if match.concept_id or match.method == "function_label":
            read += 1
        else:
            unread.append(mention.norm)
    return read, unread


def measure(texts):
    with ProcessPoolExecutor(4) as pool:
        labels = list(pool.map(read_label, texts, chunksize=50))
    read = sum(label[0] for label in labels)
    unread = collections.Counter(expression for label in labels for expression in label[1])
    total = read + sum(unread.values())
    return {"labels": len(labels), "expressions": total, "read": read / total if total else 0.0,
            "fully_read": sum(not label[1] for label in labels) / len(labels) if labels else 0.0}, unread


def main(argv=None):
    parser = argparse.ArgumentParser(description="Share of ingredient expressions the dictionary reads.")
    parser.add_argument("products")
    parser.add_argument("--olcum", action="store_true", help="measurement part: rates only")
    parser.add_argument("--ilk", type=int, default=200, help="how many unread expressions to list (development part)")
    args = parser.parse_args(argv)
    texts = [text for norm, text in read_texts(args.products).items() if in_measurement_part(norm) == args.olcum]
    rates, unread = measure(texts)
    print(f"{'ölçüm' if args.olcum else 'geliştirme'}: {rates['labels']} etiket, {rates['expressions']} ifade, "
          f"okunan %{100 * rates['read']:.1f}, tamamı okunan etiket %{100 * rates['fully_read']:.1f}")
    if not args.olcum:
        for expression, count in unread.most_common(args.ilk):
            print(f"{count}\t{expression}")


if __name__ == "__main__":
    sys.exit(main())
