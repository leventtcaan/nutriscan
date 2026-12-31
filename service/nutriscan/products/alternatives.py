"""Products to look at after an unsuitable one (Ö-16): stored labels that pass the same rule engine as a scanned label.

A candidate is never a result. The stored label can be old or wrong, so the shopper reads the package again, and every
candidate carries its label date and source for that reason. A label is left out whenever we cannot tell:
  - no ingredient text, or text that is not Turkish (a package from another market may have another recipe);
  - even one phrase the dictionary could not read, on the label or in a warning on the photos: on real labels that phrase
    can be "durum buğdayı irmiği" (wheat);
  - a phrase that was only read by similarity ("Eker", a brand, is close to "şeker"), or a food that is itself made of
    others and does not list them ("kek" does not say flour);
  - a product name that names what the label does not ("Çilekli Yoğurt" with no milk in the text);
  - the source's separate allergen fields name something a rule targets, or something we cannot place;
  - a package last seen more than 24 months ago;
  - a rule that found something or missed a nutrition value, even if its outcome is only "Doğrulanamadı".
"""
import re
import threading
from dataclasses import dataclass
from datetime import date

from .. import pipeline
from ..matching import UNRECOGNISED_METHODS, Match
from ..rules import evaluate
from ..text import Mention, normalize
from ..types import SEVERITY_BY_LABEL, Outcome
from . import db
from .find import ProductFinder

MAX_CANDIDATES = 20
MAX_SCREENED = 200              # labels put through the rule engine in one request
MAX_PARALLEL = 4                # a slow database may hold this many requests, never the threads that serve /v1/analyses
STATEMENT_TIMEOUT_MS = 2_000
CERTAIN_METHODS = frozenset({"exact", "plural", "e_code", "noise"})
COMPOUND_FOODS = frozenset({"en:cake", "en:biscuit", "en:neapolitan-wafer", "en:bread", "en:dough", "en:chocolate", "en:ice-cream",
                            "en:sauce", "en:condiment"})
MAX_NAME_PHRASE_WORDS = 3
MAX_AGE_MONTHS = 24
# Allergen ids of the source → our concepts. An id that is not here is not guessed: the product is left out.
SOURCE_ALLERGENS = {
    "en:gluten": "en:gluten", "en:milk": "en:milk", "en:eggs": "en:egg", "en:nuts": "en:tree-nut", "en:peanuts": "en:peanut",
    "en:soybeans": "en:soya-bean", "en:sesame-seeds": "en:sesame", "en:celery": "en:celery", "en:mustard": "en:mustard",
    "en:lupin": "en:lupin-bean", "en:fish": "en:fish", "en:crustaceans": "en:crustacean", "en:molluscs": "en:mollusc",
    "en:sulphur-dioxide-and-sulphites": "en:sulfite",
}
_WITH_SUFFIX = re.compile(r"(?<=\w{2})l[ıiuü]$")
_FINDING_RULES = frozenset({"varlik", "icerebilir", "eksik_veri"})
_CAUTION = Outcome.CAUTION.severity
_NUTRITION = {"sekerler_g_100": "sugars_g", "karbonhidrat_g_100": "carbohydrate_g", "tuz_g_100": "salt_g",
              "sodyum_g_100": "sodium_g"}

# Newest label per product; the stored reading only saves the engine from labels it would reject anyway.
_LABELS = """
    SELECT p.barcode, p.name, p.brand, l.source, l.seen_on, l.ingredients_text, coalesce(o.statements, '{}') AS statements,
           l.sugars_g, l.carbohydrate_g, l.salt_g, l.sodium_g, l.declared_allergens, l.declared_traces, r.phrase_count,
           l.seen_on >= %(today)s::date - make_interval(months => %(months)s) AS recent,
           l.ingredients_lang IS NOT DISTINCT FROM 'tr' AND r.unread_count = 0 AND r.phrase_count > 0
             AS readable
    FROM products.product_category c
    JOIN products.product p ON p.id = c.product_id
    CROSS JOIN LATERAL (SELECT * FROM products.product_label
                        WHERE product_id = p.id ORDER BY source_version DESC, id DESC LIMIT 1) l
    LEFT JOIN products.label_reading r ON r.label_id = l.id
    LEFT JOIN products.pack_photo o ON o.product_id = p.id
    WHERE c.category = %(category)s
    ORDER BY l.seen_on DESC, p.barcode"""


class Unavailable(Exception):
    """The product database cannot answer now. Carries no detail: the cause may hold a connection string."""


@dataclass(frozen=True)
class Candidate:
    barcode: str
    name: str | None
    brand: str | None
    source: str
    seen_on: date
    results: dict             # condition id → outcome label
    phrase_count: int         # phrases read on the label


@dataclass(frozen=True)
class Alternatives:
    candidates: list
    products: int             # in the category
    readable: int             # of those, with a Turkish label the dictionary reads completely


def _outcomes(row):
    bands = [step.split("=")[1] for part in (row["bantlar"] or "").split(";") for step in part.split("|") if "=" in step]
    return bands or [row["sonuc"]]


def can_screen(condition, rules):
    """Whether the active rules can warn about a product at all. Without such a rule every product would look clean:
    no reviewed row yet, or rows that never say more than "Doğrulanamadı" (phenylketonuria)."""
    return any(SEVERITY_BY_LABEL.get(outcome, 0) >= _CAUTION
               for row in rules if row["durum"] == condition for outcome in _outcomes(row))


def _unlisted_compound(mention, match, dictionary):
    explained = any(dictionary.match(child.norm).concept_id for child in mention.children)      # "kek (4)" explains nothing
    return bool(match.concept_id and not explained
                and COMPOUND_FOODS & {match.concept_id, *dictionary.ancestors(match.concept_id)})


def _foods_in(name, dictionary):
    """The dictionary's own words that stand in a product name, as ingredient text."""
    words = [word for w in normalize(name or "").split() for word in dict.fromkeys((w, _WITH_SUFFIX.sub("", w)))]     # "sütlü" → "süt"
    phrases = (" ".join(words[i:i + n]) for n in range(1, MAX_NAME_PHRASE_WORDS + 1) for i in range(len(words) - n + 1))
    return ", ".join(phrase for phrase in phrases if phrase in dictionary.index)


def _has_finding(results, rules):
    kinds = {row["kural_id"]: row["kural_turu"] for row in rules}
    return any(SEVERITY_BY_LABEL[result["sonuc"]] >= _CAUTION
               or any(kinds.get(reason["kural_id"]) in _FINDING_RULES for reason in result["kurallar"])
               for result in results.values())


def _lacks_a_value(nutrition, conditions, rules):
    """An amount rule without its input does not fire, which must not look like a pass."""
    known = {field for field, value in nutrition.items() if value is not None}
    if "tuz_g_100" in known:
        known.add("sodyum_g_100")                    # the engine derives sodium from salt
    return any(row["kural_turu"] == "miktar" and row["durum"] in conditions and row["hedef"] not in known for row in rules)


def _declared(label):
    """(contains, may contain) of the source's allergen fields as matched mentions, or None if a field or id is unknown."""
    groups = []
    for kind, field in (("ingredient", "declared_allergens"), ("may_contain", "declared_traces")):
        if label[field] is None or any(tag not in SOURCE_ALLERGENS for tag in label[field]):
            return None
        groups.append([(Mention(tag, tag, kind), Match(SOURCE_ALLERGENS[tag], "exact", 1.0, tag)) for tag in label[field]])
    return groups


def passes(label, conditions, dictionary, rules):
    """{condition: outcome label} when no selected condition has a finding, else None."""
    nutrition = {field: None if label[column] is None else float(label[column]) for field, column in _NUTRITION.items()}
    if _lacks_a_value(nutrition, conditions, rules):
        return None

    def analyze(text, liquid=True):
        return pipeline.analyze(text, nutrition, liquid, conditions, dictionary=dictionary, rules=rules)

    analysis = analyze(label["ingredients_text"])
    if any(match.method not in CERTAIN_METHODS for _, match in (*analysis.matched, *analysis.may_matched)):
        return None
    if not any(match.concept_id for _, match in analysis.matched):
        return None                                  # nothing was read, so nothing was checked
    if any(_unlisted_compound(mention, match, dictionary) for mention, match in analysis.matched):
        return None
    # The source does not say whether values are per 100 g or 100 ml, so the label must pass the limits for both.
    if any(_has_finding(results, rules) for results in (analysis.results, analyze(label["ingredients_text"], liquid=False).results)):
        return None
    if (declared := _declared(label)) is None:
        return None
    if any(declared) and _has_finding(evaluate(dictionary, *declared, "", nutrition, True, conditions, rules), rules):
        return None
    # A typed list often leaves out "Eser miktarda süt içerebilir"; what the photos of the package say counts too.
    if label["statements"]:
        said = analyze(".\n".join(label["statements"]))
        unread = any(match.method in UNRECOGNISED_METHODS or match.is_guess for _, match in (*said.matched, *said.may_matched))
        if unread or _has_finding(said.results, rules):
            return None
    if (foods := _foods_in(label["name"], dictionary)) and _has_finding(analyze(foods).results, rules):
        return None
    return {condition: result["sonuc"] for condition, result in analysis.results.items()}


class ProductCatalog:
    """Read-only access for the API. A new connection per request: a restarted database needs no repair here."""

    def __init__(self, dsn, today=date.today):
        self._dsn, self._today = dsn, today
        self._finder = ProductFinder(self._query)
        self._slots = threading.BoundedSemaphore(MAX_PARALLEL)
        self.status = "unavailable"                  # of the last use, for /healthz
        try:
            self._query("SELECT 1 FROM products.product_label LIMIT 1")
        except Unavailable:
            pass                                     # the service starts without its product database

    def _query(self, sql, parameters=()):
        import psycopg
        from psycopg.rows import dict_row

        try:
            options = f"-c statement_timeout={STATEMENT_TIMEOUT_MS} -c default_transaction_read_only=on"
            with db.connect(self._dsn, options=options, row_factory=dict_row) as connection:
                rows = connection.execute(sql, parameters).fetchall()
            self.status = "ok"
            return rows
        except (psycopg.Error, OSError):
            self.status = "unavailable"
            raise Unavailable from None

    def listed(self):
        """Names and brands for the app (`NameIndex.listed`)."""
        return self._finder.names().listed()

    def warm(self):
        try:
            self._finder.names()
        except Unavailable:
            pass                                     # the first question reads them instead

    def _in_slot(self, read, *arguments):
        if not self._slots.acquire(blocking=False):
            raise Unavailable
        try:
            return read(*arguments)
        finally:
            self._slots.release()

    def identify(self, barcode=None, front_text=None):
        """The product with this barcode, or the few whose names stand on the front of the package (`find.py`)."""
        return self._in_slot(self._finder.by_barcode, barcode) if barcode else self._in_slot(self._finder.by_front, front_text)

    def find(self, category, conditions, dictionary, rules):
        return self._in_slot(self._find, category, conditions, dictionary, rules)

    def _find(self, category, conditions, dictionary, rules):
        labels = self._query(_LABELS, {"category": category, "today": self._today(), "months": MAX_AGE_MONTHS})
        readable = [label for label in labels if label["readable"]]
        recent = [label for label in readable if label["recent"]]
        candidates = []
        if all(can_screen(condition, rules) for condition in conditions):
            for label in recent[:MAX_SCREENED]:
                if (results := passes(label, conditions, dictionary, rules)) is not None:
                    candidates.append(Candidate(label["barcode"], label["name"], label["brand"], label["source"],
                                                label["seen_on"], results, label["phrase_count"]))
                    if len(candidates) == MAX_CANDIDATES:
                        break
        return Alternatives(candidates, len(labels), len(readable))
