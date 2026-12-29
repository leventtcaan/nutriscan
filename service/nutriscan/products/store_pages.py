"""Ingredient lists from the product pages of a shop (data/kaynaklar.csv: sok-market). The pages are collected outside this
repository and stay outside it; this module reads the collected file and fills products.store_page."""
import json
import re
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date

from .find import _words

SOURCE = "sok-market"
_TITLE_END = " - Cepte Şok"
_CODE = re.compile(r"-p-(\d{1,12})$")
_SIZE = re.compile(r"(\d+(?:[.,]\d+)?)\s*(kg|gr|g|ml|lt|l)\b", re.I)
_LETTERS = re.compile(r"[^\W\d_]{3,}")


@dataclass(frozen=True)
class StorePage:
    url: str
    name: str
    brand: str | None
    ingredients_text: str
    statements: list[str] = field(default_factory=list)

    @property
    def own_barcode(self):
        return "99" + _CODE.search(self.url)[1].zfill(12)


def _line_after(text, heading):
    _, found, rest = text.partition(f"\n{heading}\n")
    return rest.split("\n", 1)[0].strip() if found else ""


def read_page(page):
    """`page`: {"url", "title", "metin"}. None when it has no ingredient list or no product number."""
    facts = page["metin"][page["metin"].find("Ürün Bilgisi"):]
    ingredients = _line_after(facts, "İçindekiler")
    name = page["title"].removesuffix(_TITLE_END).strip()
    if not name or not _LETTERS.search(ingredients) or not _CODE.search(page["url"]):
        return None
    said = [each.strip() for each in re.split(r"(?<=[.!])\s+", _line_after(facts, "Alerjen Uyarısı")) if _LETTERS.search(each)]
    return StorePage(page["url"], name, _line_after(facts, "Marka") or None, ingredients, said)


def _size(name):
    if not (found := _SIZE.search(name or "")):
        return None
    return float(found[1].replace(",", ".")) * (1000 if found[2].lower() in ("kg", "l", "lt") else 1)


def barcodes_of(page, known):
    """The products of ours this page is about. Only with every word of name and brand the same, and no other size: "kakaolu"
    for "meyveli" would give one cake the ingredients of another."""
    size = _size(page.name)
    return [barcode for barcode, name in known.get(frozenset(_words(page.name) | _words(page.brand)), ())
            if size is None or _size(name) in (None, size)]


def load(connection, lines, seen_on: date):
    """Replaces what this shop gave before. Returns (pages with a list, products of ours that they name)."""
    known = defaultdict(list)
    for row in connection.execute("SELECT barcode, name, brand FROM products.product WHERE name IS NOT NULL").fetchall():
        barcode, name, brand = row.values() if isinstance(row, dict) else row
        known[frozenset(_words(name) | _words(brand))].append((barcode, name))
    pages = {page.own_barcode: page for line in lines if line.strip() and (page := read_page(json.loads(line)))}
    rows = {}
    for page in pages.values():
        for barcode in barcodes_of(page, known) or [page.own_barcode]:
            rows.setdefault(barcode, page)
    with connection.transaction(), connection.cursor() as cursor:
        cursor.execute("DELETE FROM products.store_page WHERE source = %s", (SOURCE,))
        cursor.executemany(
            """INSERT INTO products.store_page (barcode, source, url, name, brand, ingredients_text, statements, seen_on)
               VALUES (%s, %s, %s, %s, %s, %s, %s, %s)""",
            [(barcode, SOURCE, p.url, p.name, p.brand, p.ingredients_text, p.statements, seen_on) for barcode, p in rows.items()])
    return len(pages), sum(not barcode.startswith("99") for barcode in rows)
