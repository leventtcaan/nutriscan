"""How much of real Turkish ingredient lists does the dictionary read? (A2)

    PYTHONPATH=service python data/sozluk_kapsam.py <products.csv|.jsonl>             development part: rates + unread expressions
    PYTHONPATH=service python data/sozluk_kapsam.py <products.csv|.jsonl> --olcum     measurement part (30 %): rates only
    … --onayli      only the dictionary rows two people reviewed: what a public server reads (default: draft rows too)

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

from nutriscan.api.versions import build_versions
from nutriscan.matching import Dictionary
from nutriscan.pipeline import analyze
from nutriscan.text import normalize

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


@functools.cache
def _dictionary(include_drafts):
    dictionary = Dictionary(include_drafts=include_drafts)
    dictionary.match = functools.cache(dictionary.match)          # the same expression occurs on many labels
    return dictionary


def read_label(text, include_drafts=True):
    """(read, unread expressions) of one label, read by the function the service calls. Split leftovers such as a lone
    number count on neither side."""
    analysis = analyze(text, {}, False, [], dictionary=_dictionary(include_drafts), rules=[])
    read, unread = 0, []
    for mention, match in analysis.matched + analysis.may_matched:
        if match.method == "noise":
            continue
        if match.concept_id or match.method == "function_label":
            read += 1
        else:
            unread.append(mention.norm)
    return read, unread


def measure(texts, include_drafts=True):
    with ProcessPoolExecutor(4) as pool:
        labels = list(pool.map(functools.partial(read_label, include_drafts=include_drafts), texts, chunksize=50))
    read = sum(label[0] for label in labels)
    unread = collections.Counter(expression for label in labels for expression in label[1])
    total = read + sum(unread.values())
    return {"labels": len(labels), "expressions": total, "read": read / total if total else 0.0,
            "fully_read": sum(not label[1] for label in labels) / len(labels) if labels else 0.0}, unread


def main(argv=None):
    parser = argparse.ArgumentParser(description="Share of ingredient expressions the dictionary reads.")
    parser.add_argument("products")
    parser.add_argument("--olcum", action="store_true", help="measurement part: rates only")
    parser.add_argument("--onayli", action="store_true", help="only reviewed dictionary rows, as on a public server")
    parser.add_argument("--ilk", type=int, default=200, help="how many unread expressions to list (development part)")
    args = parser.parse_args(argv)
    texts = [text for norm, text in read_texts(args.products).items() if in_measurement_part(norm) == args.olcum]
    rates, unread = measure(texts, include_drafts=not args.onayli)
    print(f"sözlük: {'yalnız onaylı satırlar' if args.onayli else 'taslak satırlar dahil'}, kb {build_versions([], drafts=not args.onayli)['kb']}")
    print(f"{'ölçüm' if args.olcum else 'geliştirme'}: {rates['labels']} etiket, {rates['expressions']} ifade, "
          f"okunan %{100 * rates['read']:.1f}, tamamı okunan etiket %{100 * rates['fully_read']:.1f}")
    if not args.olcum:
        for expression, count in unread.most_common(args.ilk):
            print(f"{count}\t{expression}")


if __name__ == "__main__":
    sys.exit(main())
