"""Which measured packages did the dictionary's authors already see? (data leakage)

    python -m eval.kod.leakage <products file used by data/sozluk_kapsam.py> <list.json>

data/sozluk_kapsam.py grew the dictionary from the development part of the Open Food Facts labels. A package whose list is
in that part moves to the set "off-gorulmus", so it is reported apart. Same text means seen, whatever the barcode.
"""
import json
import pathlib
import sys

from .labels import ROOT

sys.path.insert(0, str(ROOT / "data"))
from sozluk_kapsam import _FIELDS, in_measurement_part, normalize, read_texts  # noqa: E402

SEEN = "off-gorulmus"


def split(photos, products_file):
    """The photo list with every package marked "off" or "off-gorulmus"."""
    seen = {norm for norm in read_texts(products_file) if not in_measurement_part(norm)}
    codes = set()
    with pathlib.Path(products_file).open(encoding="utf-8") as file:
        for row in map(json.loads, filter(str.strip, file)):
            text = next((row[field] for field in _FIELDS if (row.get(field) or "").strip()), "")
            if normalize(text) in seen:
                codes.add(str(row["barcode"]).lstrip("0"))
    return [{**photo, "kume": SEEN if photo["paket"].lstrip("0") in codes else "off"} for photo in photos]


def main(products_file, list_file):
    path = pathlib.Path(list_file)
    photos = split(json.loads(path.read_text(encoding="utf-8")), products_file)
    path.write_text(json.dumps(photos, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print({name: sum(p["kume"] == name for p in photos) for name in ("off", SEEN)})


if __name__ == "__main__":
    main(*sys.argv[1:])
