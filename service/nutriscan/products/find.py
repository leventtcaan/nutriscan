"""Which product is this? By its barcode, or by the words on the front of the package (Ö-23).

It says what a package is and what the source recorded about it, never whether it fits: the recorded text can be old or
belong to another recipe. The app therefore shows it as a warning at most, and asks for the back of the package.
"""
import math
import re
import time
import unicodedata
from collections import Counter
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from ..text import fold, normalize

MAX_FOUND = 3
MIN_NAME_SHARE = 0.5            # of the product's own words, by how rare they are, that must stand on the package
MIN_WORDS = 2                   # one common word ("süt") is on half of the shelf
MIN_MISREAD_LETTERS = 5         # from this length on, one misread letter is allowed
MIN_STEM, MAX_ENDING = 4, 4    # "çeşni" and "çeşnisi": one word and its ending
MISREAD, ENDING = 0.9, 0.85     # how much such a word counts beside one that is printed letter by letter
UNSAID = 0.5                    # how much a word of the name that is not on the package counts against it
MIN_FOOD_TEXTS = 3              # a word on this many ingredient lists is a food, not a name
INDEX_SECONDS = 3_600           # names are read again after this, so a new load shows up without a restart
_WORD = re.compile(r"[^\W\d_]{2,}")
# The size and the kind of package are on every shelf; as rare "words" they would decide which product it is.
_NOT_A_NAME = frozenset({"gr", "kg", "ml", "lt", "cl", "li", "lu", "adet", "paket", "pet", "net", "ve", "ile", "the"})
_WITH = re.compile(r"(?<=\w\w)[lL][ıiuü]$")                                             # "fındıklı": with hazelnuts
# A name with one of these promises that something is missing, or names a taste and not a food.
_NOT_SAID = re.compile(r"\b(?:gluten|laktoz|süt|şeker|yumurta|tuz)s[ıiuü]z|\b(?:free|vegan|bitkisel|plant|aroma\w*|tad\w*|lezzet\w*)\b")
_OF = ((re.compile(r"(?<=\w\w[aeıioöuü])s[ıiuü]$"), ""), (re.compile(r"ğ[ıiuü]$"), "k"), (re.compile(r"(?<=\w\w)[ıiuü]$"), ""))   # "peyniri", "balığı"
# "Portakal kremalı" is a filling, a "cream" can be for the skin, and a "latte mix" can be made with coconut.
_FILLINGS = frozenset({"krema", "kaplama", "sos", "dolgu", "latte", "cream"})

_FIELDS = """p.barcode, p.name, p.brand, l.source, l.seen_on, coalesce(l.ingredients_text, o.ingredients_text) AS ingredients_text,
             l.ingredients_text IS NULL AND o.ingredients_text IS NOT NULL AS from_photo, coalesce(o.statements, '{}') AS statements,
             o.front_jpeg, l.package_unit, l.sugars_g, l.salt_g, l.sodium_g, l.carbohydrate_g"""
_LATEST = """CROSS JOIN LATERAL (SELECT * FROM products.product_label
                    WHERE product_id = p.id ORDER BY source_version DESC, id DESC LIMIT 1) l"""
_PHOTO = "LEFT JOIN products.pack_photo o ON o.product_id = p.id"
BY_BARCODE = f"SELECT {_FIELDS} FROM products.product p {_LATEST} {_PHOTO} WHERE p.barcode = ANY(%(barcodes)s) ORDER BY p.barcode"
NAMES = f"""SELECT p.barcode, p.name, p.brand, l.seen_on, l.ingredients_text, o.front_jpeg IS NOT NULL AS pictured
            FROM products.product p {_LATEST} {_PHOTO} WHERE p.name IS NOT NULL"""


@dataclass(frozen=True)
class Found:
    barcode: str
    name: str | None
    brand: str | None
    source: str
    seen_on: date
    ingredients_text: str | None
    from_photo: bool             # the ingredients were read from a photo by a machine, not typed by a person
    statements: list[str]        # allergen statements on the photos; the typed list often leaves them out
    front_jpeg: bytes | None
    package_unit: str | None
    sugars_g: Decimal | None     # per 100 g or 100 ml: the source does not say which
    salt_g: Decimal | None
    sodium_g: Decimal | None
    carbohydrate_g: Decimal | None


def spellings(barcode):
    """A 12-digit code is the 13-digit one without its leading zero; scanners and sources use either."""
    bare = barcode.lstrip("0")
    return sorted({barcode, *(bare.zfill(size) for size in (8, 12, 13, 14) if size >= len(bare))})


def _words(text):
    plain = unicodedata.normalize("NFD", fold(normalize(text or "")))        # "Nestlé" is printed and typed as "Nestle" too
    return set(_WORD.findall("".join(ch for ch in plain if not unicodedata.combining(ch)))) - _NOT_A_NAME


def _shortened(word):
    """The word with any one letter left out. Two words that differ by one letter share one of these."""
    return {word, *(word[:i] + word[i + 1:] for i in range(len(word)))}


def _certain(dictionary, phrase):
    match = dictionary.match(phrase)
    return match.method in ("exact", "plural") or (match.method == "fuzzy" and match.score == 1.0)


def name_foods(name, dictionary):
    """The foods a product's name says it is or has, as ingredient text; None when it says none for certain.

    Turkish puts what a thing is at the end ("yağsız taze LOR PEYNİRİ") and what it has in "-lı" ("FINDIKlı gofret"). It
    is for warnings alone: a name never says what is not in the package. Checked against records that have both:
    docs/arastirma/urun-verisi.md."""
    text = normalize(name or "")
    if _NOT_SAID.search(text):
        return None
    words = _WORD.findall(text)
    found = [next((phrase for start in range(len(words)) if _certain(dictionary, phrase := " ".join(words[start:]))), None)]
    if not found[0] and words:
        # "Lor peyniri" is a cheese. But "pirinç sütü" is made of the rice before it, and is no milk: then that food counts.
        kind = next((stem for ending, end in _OF if (stem := ending.sub(end, words[-1])) != words[-1] and _certain(dictionary, stem)), None)
        found = [words[-2] if kind and len(words) > 1 and _certain(dictionary, words[-2]) else kind]
    if found[0] in _FILLINGS:
        found = [None]
    for before, word in zip(["", *words], words):
        food = _WITH.sub("", word)
        # "Hindistan cevizli" is no walnut: together the two words are the name of something else.
        if food == word or food in _FILLINGS or (before and any(known.startswith(f"{before} {food}") for known in dictionary.index)):
            continue
        if _certain(dictionary, food):
            found.append(food)
    return ", ".join(dict.fromkeys(filter(None, found))) or None


class NameIndex:
    def __init__(self, rows):
        self.rows = [(row, words) for row in rows if (words := _words(row["name"]) | _words(row["brand"]))]
        seen = Counter(word for _, words in self.rows for word in words)
        self.weight = {word: math.log(1 + len(self.rows) / count) for word, count in seen.items()}
        texts = Counter(word for row in rows for word in _words(row["ingredients_text"]))
        self.foods = {word for word, count in texts.items() if count >= MIN_FOOD_TEXTS}
        self.near, self.stems = {}, {}
        for word in self.weight:
            if len(word) >= MIN_STEM:
                self.stems.setdefault(word[:MIN_STEM], []).append(word)
            if len(word) >= MIN_MISREAD_LETTERS:
                for form in _shortened(word):
                    self.near.setdefault(form, set()).add(word)

    def _on_package(self, text):
        """{word of ours that stands on the package: how sure}; a misread letter or another ending makes it less sure."""
        found = {}
        for word in _words(text):
            for known in self.stems.get(word[:MIN_STEM], ()) if len(word) >= MIN_STEM else ():
                short, long = sorted((word, known), key=len)
                if long.startswith(short) and len(long) - len(short) <= MAX_ENDING:
                    found[known] = max(found.get(known, 0), ENDING)
            if len(word) >= MIN_MISREAD_LETTERS:
                for form in _shortened(word):
                    for known in self.near.get(form, ()):
                        found[known] = max(found.get(known, 0), MISREAD)
            if word in self.weight:
                found[word] = 1
        return found

    def search(self, text):
        """Barcodes of the best few, best first. The same name twice is one answer: the record with ingredients, the newest."""
        package = self._on_package(text)
        best = {}
        for row, words in self.rows:
            common = words & package.keys()
            # "Tam yağlı süt" is on many packages without being their name: the brand, or a word that is no food, must be there.
            if len(common) < MIN_WORDS or not (common - self.foods or common & _words(row["brand"])):
                continue
            matched = sum(self.weight[word] * package[word] for word in common)
            whole = sum(self.weight[word] for word in words)
            if matched < MIN_NAME_SHARE * whole:
                continue
            key, rank = frozenset(words), (matched - UNSAID * (whole - matched), row["ingredients_text"] is not None, row["pictured"], row["seen_on"])
            if key not in best or rank > best[key][0]:
                best[key] = (rank, row["barcode"])
        return [barcode for _, barcode in sorted(best.values(), reverse=True)[:MAX_FOUND]]


class ProductFinder:
    """`query(sql, parameters)` runs one read on the product database."""

    def __init__(self, query, clock=time.monotonic):
        self._query, self._clock = query, clock
        self._names = None               # (read at, NameIndex)

    def by_barcode(self, barcode):
        return [Found(**row) for row in self._query(BY_BARCODE, {"barcodes": spellings(barcode)})][:1]

    def warm(self):
        """Reads the names now, so the first pack somebody points at does not wait for it."""
        self.by_front("")

    def by_front(self, text):
        now = self._clock()
        if self._names is None or now - self._names[0] > INDEX_SECONDS:
            self._names = (now, NameIndex(self._query(NAMES)))
        barcodes = self._names[1].search(text)
        rows = {row["barcode"]: Found(**row) for row in self._query(BY_BARCODE, {"barcodes": barcodes})} if barcodes else {}
        return [rows[barcode] for barcode in barcodes if barcode in rows]
