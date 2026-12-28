"""Which product is this? By its barcode, or by the words on the front of the package (Ö-23).

It says what a package is and what the source recorded about it, never whether it fits: the recorded text can be old or
belong to another recipe. The app therefore shows it as a warning at most, and asks for the back of the package.
"""
import math
import re
import time
from collections import Counter
from dataclasses import dataclass
from datetime import date

from ..text import fold, normalize

MAX_FOUND = 3
MIN_NAME_SHARE = 0.75           # of the product's own words, by how rare they are, that must stand on the package
MIN_WORDS = 2                   # one common word ("süt") is on half of the shelf
MIN_MISREAD_LETTERS = 5         # from this length on, one misread letter is allowed
MIN_FOOD_TEXTS = 3              # a word on this many ingredient lists is a food, not a name
INDEX_SECONDS = 3_600           # names are read again after this, so a new load shows up without a restart
_WORD = re.compile(r"[^\W\d_]{2,}")
_WITH = re.compile(r"(?<=\w\w)[lL][ıiuü]$")                                             # "fındıklı": with hazelnuts
# A name with one of these promises that something is missing, or names a taste and not a food.
_NOT_SAID = re.compile(r"\b(?:gluten|laktoz|süt|şeker|yumurta|tuz)s[ıiuü]z|\b(?:free|vegan|bitkisel|plant|aroma\w*|tad\w*|lezzet\w*)\b")
_OF = ((re.compile(r"(?<=\w\w[aeıioöuü])s[ıiuü]$"), ""), (re.compile(r"ğ[ıiuü]$"), "k"), (re.compile(r"(?<=\w\w)[ıiuü]$"), ""))   # "peyniri", "balığı"
# "Portakal kremalı" is a filling, a "cream" can be for the skin, and a "latte mix" can be made with coconut.
_FILLINGS = frozenset({"krema", "kaplama", "sos", "dolgu", "latte", "cream"})

_FIELDS = """p.barcode, p.name, p.brand, l.source, l.seen_on, l.ingredients_text"""
_LATEST = """CROSS JOIN LATERAL (SELECT * FROM products.product_label
                    WHERE product_id = p.id ORDER BY source_version DESC, id DESC LIMIT 1) l"""
BY_BARCODE = f"SELECT {_FIELDS} FROM products.product p {_LATEST} WHERE p.barcode = ANY(%(barcodes)s) ORDER BY p.barcode"
NAMES = f"""SELECT p.barcode, p.name, p.brand, l.seen_on, l.ingredients_text
            FROM products.product p {_LATEST} WHERE p.name IS NOT NULL"""


@dataclass(frozen=True)
class Found:
    barcode: str
    name: str | None
    brand: str | None
    source: str
    seen_on: date
    ingredients_text: str | None


def spellings(barcode):
    """A 12-digit code is the 13-digit one without its leading zero; scanners and sources use either."""
    bare = barcode.lstrip("0")
    return sorted({barcode, *(bare.zfill(size) for size in (8, 12, 13, 14) if size >= len(bare))})


def _words(text):
    return set(_WORD.findall(fold(normalize(text or ""))))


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
        self.near = {}
        for word in self.weight:
            if len(word) >= MIN_MISREAD_LETTERS:
                for form in _shortened(word):
                    self.near.setdefault(form, set()).add(word)

    def _on_package(self, text):
        """Our words that stand on the package, a misread letter allowed in the longer ones."""
        found = set()
        for word in _words(text):
            if word in self.weight:
                found.add(word)
            elif len(word) >= MIN_MISREAD_LETTERS:
                found.update(*(self.near.get(form, ()) for form in _shortened(word)))
        return found

    def search(self, text):
        """Barcodes of the best few, best first. The same name twice is one answer: the record with ingredients, the newest."""
        package = self._on_package(text)
        best = {}
        for row, words in self.rows:
            common = words & package
            # "Tam yağlı süt" is on many packages without being their name: the brand, or a word that is no food, must be there.
            if len(common) < MIN_WORDS or not (common - self.foods or common & _words(row["brand"])):
                continue
            matched = sum(self.weight[word] for word in common)
            if matched < MIN_NAME_SHARE * sum(self.weight[word] for word in words):
                continue
            key, rank = frozenset(words), (matched, row["ingredients_text"] is not None, row["seen_on"])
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

    def by_front(self, text):
        now = self._clock()
        if self._names is None or now - self._names[0] > INDEX_SECONDS:
            self._names = (now, NameIndex(self._query(NAMES)))
        barcodes = self._names[1].search(text)
        rows = {row["barcode"]: Found(**row) for row in self._query(BY_BARCODE, {"barcodes": barcodes})} if barcodes else {}
        return [rows[barcode] for barcode in barcodes if barcode in rows]
