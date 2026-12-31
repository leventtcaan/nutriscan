"""Write labels and their readings. Both steps can be repeated safely: a second run changes nothing."""
import functools
import hashlib
import json
import pathlib
from dataclasses import dataclass
from itertools import batched

from .. import config, pipeline, text
from ..matching import UNRECOGNISED_METHODS, Dictionary, closest, lexical
from .off_record import NUTRIENT_COLUMNS, SOURCE
from .pack_text import read_pack

BATCH = 500
_LABEL_COLUMNS = ("product_id", "source", "source_version", "seen_on", "ingredients_text", "ingredients_lang", "package_unit",
                  *NUTRIENT_COLUMNS, "declared_allergens", "declared_traces", "content_sha256")
# Returns no row for a record that is not newer than the one we have; then nothing about the product changes.
_UPSERT_PRODUCT = """
    INSERT INTO products.product (barcode, name, brand, record_version) VALUES (%s, %s, %s, %s)
    ON CONFLICT (barcode) DO UPDATE SET name = EXCLUDED.name, brand = EXCLUDED.brand, record_version = EXCLUDED.record_version
    WHERE product.record_version < EXCLUDED.record_version
    RETURNING id"""
# A newer record that says exactly the same adds no label row.
_INSERT_LABEL = f"""
    INSERT INTO products.product_label ({", ".join(_LABEL_COLUMNS)})
    SELECT {", ".join(f"%({c})s" for c in _LABEL_COLUMNS)}
    WHERE %(content_sha256)s IS DISTINCT FROM (
      SELECT content_sha256 FROM products.product_label
      WHERE product_id = %(product_id)s AND source = %(source)s ORDER BY source_version DESC LIMIT 1)"""


def load(connection, records):
    """(products added or changed, label rows added). `records`: LabelRecord, in any order."""
    products = labels = 0
    for batch in batched(records, BATCH):
        with connection.transaction(), connection.cursor() as cursor:
            cursor.executemany(_UPSERT_PRODUCT, [(r.barcode, r.name, r.brand, r.source_version) for r in batch], returning=True)
            accepted = []
            for record in batch:
                if row := cursor.fetchone():
                    accepted.append((row[0], record))
                cursor.nextset()
            cursor.execute("DELETE FROM products.product_category WHERE product_id = ANY(%s)", ([i for i, _ in accepted],))
            cursor.executemany("INSERT INTO products.product_category (product_id, category) VALUES (%s, %s) ON CONFLICT DO NOTHING",
                               [(i, category) for i, r in accepted for category in r.categories])
            cursor.executemany(_INSERT_LABEL, [
                {"product_id": i, "source": SOURCE, "source_version": r.source_version, "seen_on": r.seen_on,
                 "ingredients_text": r.ingredients_text, "ingredients_lang": r.ingredients_lang, "package_unit": r.package_unit,
                 **r.nutrition, "declared_allergens": list(r.declared_allergens), "declared_traces": list(r.declared_traces),
                 "content_sha256": r.content_sha256} for i, r in accepted])
            products += len(accepted)
            labels += max(cursor.rowcount, 0) if accepted else 0
    return products, labels


_UPSERT_PHOTO = """
    INSERT INTO products.pack_photo (product_id, ingredients_text, statements, front_jpeg)
    SELECT id, %s, %s, %s FROM products.product WHERE barcode = %s
    ON CONFLICT (product_id) DO UPDATE SET ingredients_text = EXCLUDED.ingredients_text, statements = EXCLUDED.statements,
                                           front_jpeg = EXCLUDED.front_jpeg"""


def load_photos(connection, packs, dictionary=None):
    """Rows written. `packs`: (barcode, words of each photo, small front picture or None); a product we lack is skipped."""
    dictionary = dictionary or Dictionary()      # "8 porsiyon içerir" reads like a statement but names nothing we know
    written = 0
    for batch in batched(packs, BATCH):
        rows = [(pack.ingredients_text, [each for each in pack.statements if read_label(dictionary, each).concepts], front, barcode)
                for barcode, texts, front in batch for pack in (read_pack(texts),)]
        with connection.transaction(), connection.cursor() as cursor:
            cursor.executemany(_UPSERT_PHOTO, rows)
            written += cursor.rowcount
    return written


@dataclass(frozen=True)
class Reading:
    phrase_count: int
    unread: list[str]
    concepts: set[tuple[str, str]]       # (concept id, 'contains' | 'may_contain')


def read_label(dictionary, ingredients_text):
    """What a scan reads on this text, reduced to what the store keeps."""
    analysis = pipeline.analyze(ingredients_text, {}, False, [], dictionary=dictionary, rules=[])
    pairs = [(relation, mention, match)
             for relation, group in (("contains", analysis.matched), ("may_contain", analysis.may_matched))
             for mention, match in group if match.method != "noise"]
    return Reading(
        phrase_count=len(pairs),
        unread=[mention.norm for _, mention, match in pairs if match.method in UNRECOGNISED_METHODS],
        concepts={(match.concept_id, relation) for relation, _, match in pairs if match.concept_id},
    )


def reader_version():
    """Changes whenever the dictionary, a threshold or the code that reads a label changes."""
    modules = (text, pipeline, lexical, closest, config)
    paths = [*sorted(p for p in config.concepts_path().parent.iterdir() if p.suffix in (".csv", ".toml")),
             config.thresholds_path(), *(pathlib.Path(m.__file__) for m in modules), pathlib.Path(__file__)]
    digests = [hashlib.sha256(path.read_bytes()).hexdigest() for path in paths]
    return hashlib.sha256(json.dumps(digests).encode()).hexdigest()[:12]


def read_labels(connection, dictionary=None, version=None):
    """Read every current Turkish label that has no reading by this version; returns how many were read. The splitter knows
    Turkish only: it would read "may contain milk" as "contains milk", so other languages stay unread."""
    if dictionary is None:
        text.reload_patterns()
        dictionary = Dictionary()
        dictionary.match = functools.cache(dictionary.match)      # the same phrases repeat across thousands of labels
    version = version or reader_version()
    pending = connection.execute("""
        SELECT l.id, l.ingredients_text FROM products.current_label l
        LEFT JOIN products.label_reading r ON r.label_id = l.id
        WHERE l.ingredients_text IS NOT NULL AND l.ingredients_lang = 'tr' AND r.reader_version IS DISTINCT FROM %s
        ORDER BY l.id""", (version,)).fetchall()
    for batch in batched(pending, BATCH):
        readings = [(label_id, read_label(dictionary, ingredients)) for label_id, ingredients in batch]
        with connection.transaction(), connection.cursor() as cursor:
            cursor.execute("DELETE FROM products.label_reading WHERE label_id = ANY(%s)", ([i for i, _ in readings],))
            cursor.executemany("INSERT INTO products.label_reading VALUES (%s, %s, %s, %s, %s)",
                               [(i, version, r.phrase_count, len(r.unread), r.unread) for i, r in readings])
            cursor.executemany("INSERT INTO products.product_concept VALUES (%s, %s, %s)",
                               [(i, concept, relation) for i, r in readings for concept, relation in sorted(r.concepts)])
    return len(pending)
