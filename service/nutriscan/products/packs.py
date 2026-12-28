"""Keeps what was read from the photo of a package, so the next person with it has the answer at once (Ö-28)."""
from . import db
from .off_record import NUTRIENT_COLUMNS

STATEMENT_TIMEOUT_MS = 2_000
_COLUMNS = ("barcode", "name", "brand", "ingredients_text", "complete", "statements", "basis", *NUTRIENT_COLUMNS)
_LIST, _TABLE = ("ingredients_text", "complete", "statements"), ("basis", *NUTRIENT_COLUMNS)
# A photo of the front says nothing about the list, and one of the list nothing about the table: each part is replaced as
# a whole or stays.
_SAVE = f"""
    INSERT INTO products.read_pack AS r ({", ".join(_COLUMNS)}) VALUES ({", ".join(f"%({c})s" for c in _COLUMNS)})
    ON CONFLICT (barcode) DO UPDATE SET read_on = current_date,
      name = coalesce(EXCLUDED.name, r.name), brand = coalesce(EXCLUDED.brand, r.brand),
      {", ".join(f"{c} = CASE WHEN EXCLUDED.ingredients_text IS NULL THEN r.{c} ELSE EXCLUDED.{c} END" for c in _LIST)},
      {", ".join(f"{c} = CASE WHEN EXCLUDED.basis IS NULL THEN r.{c} ELSE EXCLUDED.{c} END" for c in _TABLE)}"""


class PackStore:
    def __init__(self, dsn):
        self._dsn = dsn

    def save(self, barcode, pack):
        values = {**dict.fromkeys(NUTRIENT_COLUMNS), **pack.nutrition}
        with db.connect(self._dsn, options=f"-c statement_timeout={STATEMENT_TIMEOUT_MS}") as connection:
            connection.execute(_SAVE, {**values, "barcode": barcode, "name": pack.name, "brand": pack.brand, "complete": pack.complete,
                                       "ingredients_text": pack.ingredients_text, "statements": list(pack.statements), "basis": pack.basis})
