"""Keeps what was read from the photo of a package, so the next person with it has the answer at once (Ö-28)."""
from . import db
from .off_record import NUTRIENT_COLUMNS

STATEMENT_TIMEOUT_MS = 2_000
_COLUMNS = ("barcode", "name", "brand", "ingredients_text", "complete", "statements", "basis", *NUTRIENT_COLUMNS)
_LIST, _TABLE = ("ingredients_text", "complete"), ("basis", *NUTRIENT_COLUMNS)
MAX_STATEMENTS = 12              # anybody can send photos of the same package again and again
# A photo of the front says nothing about the list, and one of the list nothing about the table: each part is replaced as
# a whole or stays. A list with unread words does not replace a whole one: it can miss the very line that matters. The day
# belongs to the list. When the list stays, a warning read elsewhere on the package is added to it.
_NEW_LIST = "EXCLUDED.ingredients_text IS NOT NULL AND (EXCLUDED.complete OR NOT r.complete)"
_SAVE = f"""
    INSERT INTO products.read_pack AS r ({", ".join(_COLUMNS)}) VALUES ({", ".join(f"%({c})s" for c in _COLUMNS)})
    ON CONFLICT (barcode) DO UPDATE SET
      name = coalesce(EXCLUDED.name, r.name), brand = coalesce(EXCLUDED.brand, r.brand),
      read_on = CASE WHEN {_NEW_LIST} OR r.ingredients_text IS NULL THEN current_date ELSE r.read_on END,
      {", ".join(f"{c} = CASE WHEN {_NEW_LIST} THEN EXCLUDED.{c} ELSE r.{c} END" for c in _LIST)},
      statements = CASE WHEN {_NEW_LIST} THEN EXCLUDED.statements ELSE (r.statements || ARRAY(
        SELECT said FROM unnest(EXCLUDED.statements) AS said WHERE said <> ALL (r.statements)))[1:{MAX_STATEMENTS}] END,
      {", ".join(f"{c} = CASE WHEN EXCLUDED.basis IS NULL THEN r.{c} ELSE EXCLUDED.{c} END" for c in _TABLE)}"""


class PackStore:
    def __init__(self, dsn):
        self._dsn = dsn

    def save(self, barcode, pack):
        values = {**dict.fromkeys(NUTRIENT_COLUMNS), **pack.nutrition}
        with db.connect(self._dsn, options=f"-c statement_timeout={STATEMENT_TIMEOUT_MS}") as connection:
            connection.execute(_SAVE, {**values, "barcode": barcode, "name": pack.name, "brand": pack.brand, "complete": pack.complete,
                                       "ingredients_text": pack.ingredients_text, "statements": list(pack.statements), "basis": pack.basis})
