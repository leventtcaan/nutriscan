"""Which product is this? By its barcode, or by the words on the front of the package (Ö-23).

It says what a package is and what the source recorded about it, never whether it fits: the recorded text can be old or
belong to another recipe. The app therefore shows it as a warning at most, and asks for the back of the package.
"""
import math
import re
import threading
import time
import unicodedata
from collections import Counter
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from ..text import fold, normalize
from .pack_text import clean_list, statements_in

MAX_FOUND = 3
# How these were chosen, and how often they are wrong: docs/arastirma/urun-verisi.md. The app holds the same rules
# (app/src/features/products/catalogue.ts); tests/golden/front-matching.json keeps the two alike.
MIN_NAME_SHARE = 0.6            # of the product's own words, by how rare they are, that must stand on the package
SURE_NAME_SHARE = 0.8           # from here on the app shows the product before anybody asks
FRONT_LINES, BIG_LINES = 12, 4  # lines come largest first; a name is among the first few
MIN_WORDS = 2                   # one common word ("süt") is on half of the shelf
MIN_MISREAD_LETTERS = 5         # from this length on, one misread letter is allowed
MIN_STEM, MAX_ENDING = 4, 4    # "çeşni" and "çeşnisi": one word and its ending
MISREAD, ENDING = 0.9, 0.85     # how much such a word counts beside one that is printed letter by letter
UNSAID = 0.5                    # how much a word of the name that is not on the package counts against it
UNNAMED = 0.5                   # how much a large word on the package that is not in the name counts against it
MIN_BRAND_PRODUCTS = 2          # a brand on one product alone can be a mistake in the record
MIN_FOOD_TEXTS = 3              # a word on this many ingredient lists is a food, not a name
INDEX_SECONDS = 3_600           # names are read again after this, so a new load shows up without a restart
RETRY_SECONDS = 60              # and after this when the database did not answer
_WORD = re.compile(r"[^\W\d_]{2,}")
# The size and the kind of package are on every shelf; as rare "words" they would decide which product it is.
_NOT_A_NAME = frozenset({"gr", "kg", "ml", "lt", "cl", "li", "lu", "adet", "paket", "pet", "net", "ve", "ile", "the"})
# "Laktozsuz" in print and not in the name we know: perhaps another product, and the difference is what people look for.
# It stays a candidate: slogans say such words too (leaving it out lost 4 right products of 240, and no wrong one).
_PROMISED = re.compile(r"(?:gluten|laktoz|sut|seker|yumurta|tuz)s[iu]z")
_WITH = re.compile(r"(?<=\w\w)[lL][ıiuü]$")                                             # "fındıklı": with hazelnuts
# A name with one of these promises that something is missing, or names a taste and not a food.
_NOT_SAID = re.compile(r"\b(?:gluten|laktoz|süt|şeker|yumurta|tuz)s[ıiuü]z|\b(?:free|vegan|bitkisel|plant|aroma\w*|tad\w*|lezzet\w*)\b")
_OF = ((re.compile(r"(?<=\w\w[aeıioöuü])s[ıiuü]$"), ""), (re.compile(r"ğ[ıiuü]$"), "k"), (re.compile(r"(?<=\w\w)[ıiuü]$"), ""))   # "peyniri", "balığı"
# "Portakal kremalı" is a filling, a "cream" can be for the skin, and a "latte mix" can be made with coconut.
_FILLINGS = frozenset({"krema", "kaplama", "sos", "dolgu", "latte", "cream"})

_FIELDS = """p.barcode, p.name, p.brand, l.source, l.seen_on, coalesce(l.ingredients_text, o.ingredients_text) AS ingredients_text,
             l.ingredients_text IS NULL AND o.ingredients_text IS NOT NULL AS from_photo, coalesce(o.statements, '{}') AS statements,
             o.front_jpeg, l.package_unit, l.sugars_g, l.salt_g, l.sodium_g, l.carbohydrate_g,
             l.fat_g, l.saturated_fat_g"""
_LATEST = """CROSS JOIN LATERAL (SELECT * FROM products.product_label
                    WHERE product_id = p.id ORDER BY source_version DESC, id DESC LIMIT 1) l"""
_PHOTO = "LEFT JOIN products.pack_photo o ON o.product_id = p.id"
BY_BARCODE = f"SELECT {_FIELDS} FROM products.product p {_LATEST} {_PHOTO} WHERE p.barcode = ANY(%(barcodes)s) ORDER BY p.barcode"
NAMES = f"""SELECT p.barcode, p.name, p.brand, l.seen_on, l.ingredients_text, o.front_jpeg IS NOT NULL AS pictured
            FROM products.product p {_LATEST} {_PHOTO} WHERE p.name IS NOT NULL
            UNION ALL
            SELECT r.barcode, r.name, r.brand, r.read_on, r.ingredients_text, false FROM products.read_pack r
            WHERE r.name IS NOT NULL AND NOT EXISTS (SELECT FROM products.product p WHERE p.barcode = r.barcode)
            UNION ALL
            SELECT s.barcode, s.name, s.brand, s.seen_on, s.ingredients_text, false FROM products.store_page s
            WHERE NOT EXISTS (SELECT FROM products.product p WHERE p.barcode = s.barcode)"""
READ = """SELECT barcode, name, brand, read_on, ingredients_text, statements, basis, sugars_g, salt_g, sodium_g, carbohydrate_g,
                 fat_g, saturated_fat_g FROM products.read_pack WHERE barcode = ANY(%(barcodes)s) ORDER BY read_on DESC, barcode"""
# The shop's own words, so a list is not guessed from a photo; it is still another day's package.
STORE = "SELECT barcode, name, brand, source, url, seen_on, ingredients_text, statements FROM products.store_page WHERE barcode = ANY(%(barcodes)s)"
RECORDED = ("sugars_g", "salt_g", "sodium_g", "carbohydrate_g", "fat_g", "saturated_fat_g")
READ_SOURCE = "paket-okuma"     # data/kaynaklar.csv: a language model read a photo somebody took (Ö-28)


class Unavailable(Exception):
    """The product database cannot answer now. Carries no detail: the cause may hold a connection string."""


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
    fat_g: Decimal | None
    saturated_fat_g: Decimal | None
    url: str | None = None             # where the text stands, when that is not Open Food Facts
    shown_text: str | None = None      # the list alone, when the record holds more of the package than that


def spellings(barcode):
    """A 12-digit code is the 13-digit one without its leading zero; scanners and sources use either."""
    bare = barcode.lstrip("0")
    return sorted({barcode, *(bare.zfill(size) for size in (8, 12, 13, 14) if size >= len(bare))})


def _words(text):
    plain = unicodedata.normalize("NFD", fold(normalize(text or "")))        # "Nestlé" is printed and typed as "Nestle" too
    return set(_WORD.findall("".join(ch for ch in plain if not unicodedata.combining(ch)))) - _NOT_A_NAME


def _found(row):
    text = row["ingredients_text"]
    shown = clean_list(text) if text else None
    if shown == text:
        return Found(**row)
    said = (each for each in statements_in(text) if each not in shown)
    return Found(**{**row, "shown_text": shown, "statements": list(dict.fromkeys((*row["statements"], *said)))})


def from_reading(row, known=None):
    """What a language model read on the package, for a product without a record or whose record has no ingredients."""
    values = {name: row[name] for name in RECORDED}
    if known and row["basis"] is None:
        values = {name: getattr(known, name) for name in values}
    unit = {"per_100ml": "ml", "per_100g": "g"}.get(row["basis"], known and known.package_unit)
    return Found(barcode=known.barcode if known else row["barcode"], name=known and known.name or row["name"],
                 brand=known and known.brand or row["brand"], source=READ_SOURCE, seen_on=row["read_on"],
                 ingredients_text=row["ingredients_text"], from_photo=row["ingredients_text"] is not None,
                 statements=list(dict.fromkeys((*(known.statements if known else ()), *row["statements"]))),
                 front_jpeg=known and known.front_jpeg, package_unit=unit, **values)


def from_store(row, known=None):
    """What a shop prints on its page, for a product without a record or whose record has no ingredients."""
    values = {name: getattr(known, name, None) for name in (*RECORDED, "front_jpeg", "package_unit")}
    return _found({**values, "barcode": known.barcode if known else row["barcode"], "name": known and known.name or row["name"],
                   "brand": known and known.brand or row["brand"], "source": row["source"], "url": row["url"], "seen_on": row["seen_on"],
                   "ingredients_text": row["ingredients_text"], "from_photo": False,
                   "statements": list(dict.fromkeys((*(known.statements if known else ()), *row["statements"])))})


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


@dataclass(frozen=True)
class Named:
    barcode: str
    sure: bool                   # nearly the whole name stands on the package


class NameIndex:
    def __init__(self, rows):
        best = {}
        for row in rows:
            if words := frozenset(_words(row["name"]) | _words(row["brand"])):
                # The same name twice is one answer: the record with ingredients, with a picture, the newest.
                rank = (row["ingredients_text"] is not None, row["pictured"], row["seen_on"], row["barcode"])
                if words not in best or rank > best[words][0]:
                    best[words] = (rank, row)
        self.rows = [(row, words, _words(row["brand"])) for words, (_, row) in best.items()]
        texts = Counter(word for row in rows for word in _words(row["ingredients_text"]))
        seen = Counter(word for _, words, _ in self.rows for word in words)
        self.foods = {word for word, count in texts.items() if count >= MIN_FOOD_TEXTS and word in seen}
        self.weight = {word: math.log(1 + len(self.rows) / count) for word, count in seen.items()}
        brands = Counter(next(iter(brand)) for _, _, brand in self.rows if len(brand) == 1)
        self.brands = {word for word, count in brands.items() if count >= MIN_BRAND_PRODUCTS} - self.foods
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
        """The best few, best first. `text`: the lines of the front, the largest first."""
        lines = text.split("\n")[:FRONT_LINES]
        package, printed = self._on_package("\n".join(lines)), _words("\n".join(lines))
        large = _words("\n".join(lines[:BIG_LINES])) & self.weight.keys()
        promised = {word for word in printed if _PROMISED.fullmatch(word)}
        found = []
        for row, words, brand in self.rows:
            common = words & package.keys()
            # "Tam yağlı süt" is on many packages without being their name: the brand, or a word that is no food, must be there.
            if len(common) < MIN_WORDS or not (common - self.foods or common & brand):
                continue
            # Another brand is printed on it: "Namet dana kavurma" is not the "Dana kavurma" of somebody else.
            if printed & self.brands - words:
                continue
            matched, whole = sum(self.weight[word] * package[word] for word in common), sum(self.weight[word] for word in words)
            if matched < MIN_NAME_SHARE * whole:
                continue
            score = matched - UNSAID * (whole - matched) - UNNAMED * sum(self.weight[word] for word in large - words)
            sure = matched >= SURE_NAME_SHARE * whole and promised <= words
            found.append((round(score, 6), row["barcode"], sure, common, words, words - brand - common))
        best, said = [], []                 # said: the printed words of the sure ones so far
        for _, barcode, sure, common, words, unsaid in sorted(found, key=lambda each: each[:2], reverse=True)[:MAX_FOUND]:
            # "Meyveli" stands on the package and in a better name, "kakaolu" only in this one: its sister, not this product.
            sure = sure and not (unsaid and any(other - words for other in said))
            if sure:
                said.append(common)
            best.append(Named(barcode, sure))
        return best

    def listed(self):
        """What the app needs to do the same on the phone."""
        return {"products": [[row["barcode"], row["name"], row["brand"]] for row, _, _ in sorted(self.rows, key=lambda each: each[0]["barcode"])],
                "foods": sorted(self.foods)}


class ProductFinder:
    """`query(sql, parameters)` runs one read on the product database."""

    def __init__(self, query, clock=time.monotonic):
        self._query, self._clock = query, clock
        self._names, self._renewing = None, threading.Lock()               # (good until, NameIndex)

    def by_barcode(self, barcode):
        return self._known([barcode])

    def _known(self, barcodes):
        """In the order asked; a barcode nobody recorded or read is left out."""
        asked = {"barcodes": sorted({each for barcode in barcodes for each in spellings(barcode)})}
        rows = {row["barcode"]: _found(row) for row in self._query(BY_BARCODE, asked)} if barcodes else {}
        recorded = {barcode: next((rows[each] for each in spellings(barcode) if each in rows), None) for barcode in barcodes}
        if any(found is None or not found.ingredients_text for found in recorded.values()):
            read = {}
            for row in self._query(READ, asked):
                read.setdefault(row["barcode"], row)
            shops = {row["barcode"]: row for row in self._query(STORE, asked)}
            for barcode, found in recorded.items():
                row = next((shops[each] for each in spellings(barcode) if each in shops), None)
                if row and (found is None or not found.ingredients_text):
                    recorded[barcode] = found = from_store(row, found)
                row = next((read[each] for each in spellings(barcode) if each in read), None)
                if row and (found is None or (not found.ingredients_text and row["ingredients_text"])):
                    recorded[barcode] = from_reading(row, found)
        return [found for found in recorded.values() if found]

    def names(self):
        """One request at a time reads the names again. Meanwhile, or while the database does not answer, the old ones are used."""
        now = self._clock()
        if self._names is None or now > self._names[0]:
            if self._renewing.acquire(blocking=False):
                try:
                    self._names = (now + INDEX_SECONDS, NameIndex(self._query(NAMES)))
                except Unavailable:
                    if self._names is None:
                        raise
                    self._names = (now + RETRY_SECONDS, self._names[1])
                finally:
                    self._renewing.release()
            elif self._names is None:
                raise Unavailable
        return self._names[1]

    def by_front(self, text):
        return self._known([named.barcode for named in self.names().search(text)])
