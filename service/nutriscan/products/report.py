"""Counts behind docs/arastirma/urun-verisi.md, so the numbers can be measured again after a new load or dictionary.

Candidates are counted twice: with the active rules (what the service answers) and with the draft rows switched on in
memory (what it could answer once they are reviewed). The second is a measurement, never a result."""
from collections import Counter

from psycopg.rows import dict_row

from ..matching import Dictionary
from ..rules import active_rules, load_rules
from . import alternatives

_COVERAGE = """
    SELECT count(*) AS products,
           count(l.ingredients_text) AS with_ingredients,
           count(*) FILTER (WHERE l.ingredients_text IS NOT NULL AND l.ingredients_lang = 'tr') AS turkish,
           count(*) FILTER (WHERE l.ingredients_lang = 'tr' AND r.unread_count = 0 AND r.phrase_count > 0) AS readable,
           count(*) FILTER (WHERE l.sugars_g IS NOT NULL) AS with_sugars,
           count(*) FILTER (WHERE coalesce(l.salt_g, l.sodium_g) IS NOT NULL) AS with_salt,
           count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM products.product_category c WHERE c.product_id = l.product_id)) AS without_category
    FROM products.current_label l LEFT JOIN products.label_reading r ON r.label_id = l.id"""
_AGE = """
    SELECT extract(year FROM seen_on)::int AS year, count(*) AS products, count(*) FILTER (WHERE r.label_id IS NOT NULL) AS with_ingredients
    FROM products.current_label l LEFT JOIN products.label_reading r ON r.label_id = l.id GROUP BY 1 ORDER BY 1"""
_UNREAD = """
    SELECT least(r.unread_count, 6) AS unread, count(*) AS labels, sum(r.unread_count) AS unread_phrases, sum(r.phrase_count) AS phrases
    FROM products.current_label l JOIN products.label_reading r ON r.label_id = l.id WHERE l.ingredients_lang = 'tr' GROUP BY 1 ORDER BY 1"""
_UNREAD_PHRASES = """
    SELECT phrase, count(*) AS labels FROM products.current_label l JOIN products.label_reading r ON r.label_id = l.id,
           unnest(r.unread_phrases) AS phrase WHERE l.ingredients_lang = 'tr' GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 25"""
_CATEGORIES = """
    SELECT category, array_agg(product_id) AS ids FROM products.product_category GROUP BY 1"""
_LABELS = """
    SELECT p.name, l.product_id, l.ingredients_text, l.sugars_g, l.carbohydrate_g, l.salt_g, l.sodium_g
    FROM products.current_label l JOIN products.product p ON p.id = l.product_id
    JOIN products.label_reading r ON r.label_id = l.id
    WHERE l.ingredients_lang = 'tr' AND r.unread_count = 0 AND r.phrase_count > 0"""


def _drafts_on():
    review = {"durum_satir": "etkin", "kontrol_eden_1": "ölçüm (1)", "kontrol_eden_2": "ölçüm (2)"}
    return [{**row, **review} for row in load_rules(include_drafts=True) if row["durum_satir"] == "taslak"] + active_rules(load_rules())


def measure(connection, top=30):
    cursor = connection.cursor(row_factory=dict_row)
    rows = lambda sql: cursor.execute(sql).fetchall()                                               # noqa: E731
    dictionary, labels, categories = Dictionary(), rows(_LABELS), {r["category"]: set(r["ids"]) for r in rows(_CATEGORIES)}
    out = {"coverage": rows(_COVERAGE)[0], "age": rows(_AGE), "unread": rows(_UNREAD), "unread_phrases": rows(_UNREAD_PHRASES)}
    for name, rules in (("active", active_rules(load_rules())), ("draft", _drafts_on())):
        conditions = sorted({row["durum"] for row in load_rules(include_drafts=True)})
        passing = {c: {label["product_id"] for label in labels if alternatives.passes(label, [c], dictionary, rules) is not None}
                   if alternatives.can_screen(c, rules) else None for c in conditions}
        out[name] = {"total": {c: None if ids is None else len(ids) for c, ids in passing.items()},
                     "categories": [{"category": category, "products": len(ids), "readable": len(ids & {x["product_id"] for x in labels}),
                                     **{c: len(ids & found) for c, found in passing.items() if found is not None}}
                                    for category, ids in sorted(categories.items(), key=lambda item: (-len(item[1]), item[0]))[:top]]}
        out[name]["categories_with_five"] = dict(Counter(c for ids in categories.values() if len(ids) >= 5
                                                         for c, found in passing.items() if found and len(ids & found) >= 5))
    out["categories_of_five_or_more"] = sum(len(ids) >= 5 for ids in categories.values())
    return out
