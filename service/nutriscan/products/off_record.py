"""One raw Open Food Facts row → one label record. Nothing is guessed: a value that is missing or cannot be true is None."""
import hashlib
import html
import json
import math
import re
from dataclasses import asdict, dataclass
from datetime import date, datetime, timezone

SOURCE = "off-turkiye"
_BARCODE = re.compile(r"[0-9]{8,14}")
_CATEGORY = re.compile(r"[a-z]{2,3}:\S+")
_BREAK = re.compile(r"(?i)</?(?:br|p|div|li|ul|ol|tr)\b[^<>]*>")       # these separate words; other tags only mark them
_TAG = re.compile(r"</?[a-zA-Z][^<>]*>")
_LANGUAGE = re.compile(r"[a-z]{2,3}")
_NUTRIENTS = {      # our column: (name in the source, largest value possible in 100 g)
    "energy_kcal": ("energy-kcal", 900), "carbohydrate_g": ("carbohydrates", 100), "sugars_g": ("sugars", 100),
    "salt_g": ("salt", 100), "sodium_g": ("sodium", 40), "protein_g": ("proteins", 100), "fat_g": ("fat", 100),
    "saturated_fat_g": ("saturated-fat", 100),
}
NUTRIENT_COLUMNS = tuple(_NUTRIENTS)
_PACKAGE_UNITS = frozenset({"g", "ml"})


@dataclass(frozen=True)
class LabelRecord:
    barcode: str
    name: str | None
    brand: str | None
    categories: tuple[str, ...]
    source_version: datetime
    seen_on: date
    ingredients_text: str | None
    ingredients_lang: str | None
    package_unit: str | None      # the unit of the net quantity; the source does not say what the nutrition values are per
    nutrition: dict

    @property
    def content_sha256(self):
        """What makes a label row new: its content and the date it was seen, not the product's name or category."""
        content = {k: v for k, v in asdict(self).items() if k not in ("barcode", "name", "brand", "categories", "source_version")}
        return hashlib.sha256(json.dumps(content, sort_keys=True, ensure_ascii=False, default=str).encode("utf-8")).hexdigest()


def _clean(value):
    return " ".join(html.unescape(value).replace("\0", " ").split()) or None if value else None


def _text(entries, main_language):
    """(text, language): the Turkish text if there is one, else the text in the record's main language."""
    by_language = {e["lang"]: e["text"] for e in entries or () if _clean(e.get("text"))}
    if "tr" in by_language:
        return by_language["tr"], "tr"
    if "main" in by_language:
        return by_language["main"], main_language if _LANGUAGE.fullmatch(main_language or "") else None
    return None, None


def _label_text(value):
    """The words on the package: the source's own markup (_allergen_, *allergen*, <span>, &quot;) is removed, line ends are
    kept because the splitter reads them. Text without a letter ("()", "-") says nothing, so it is missing text."""
    text = _TAG.sub("", _BREAK.sub("\n", html.unescape(value or ""))).replace("_", "").replace("*", "").replace("\0", " ").strip()
    return text if any(ch.isalpha() for ch in text) else None


def _nutrition(entries):
    values = {e["name"]: e["100g"] for e in entries or ()}
    out = {}
    for column, (name, largest) in _NUTRIENTS.items():
        value = values.get(name)
        possible = isinstance(value, (int, float)) and math.isfinite(value) and 0 <= value <= largest
        out[column] = float(f"{value:.6g}") if possible else None      # 32-bit source floats: 0.3 arrives as 0.30000001
    return out


def from_off(row):
    """LabelRecord, or None when the row has no usable barcode or date."""
    barcode = str(row.get("code") or "").strip()
    created, modified = row.get("created_t"), row.get("last_modified_t")
    if not _BARCODE.fullmatch(barcode) or not modified or not (row.get("last_image_t") or created):
        return None
    name, _ = _text(row.get("product_name"), row.get("lang"))
    ingredients, language = _text(row.get("ingredients_text"), row.get("lang"))
    return LabelRecord(
        barcode=barcode,
        name=_clean(name),
        brand=_clean(row.get("brands")),
        categories=tuple(sorted({c for c in row.get("categories_tags") or () if _CATEGORY.fullmatch(c)})),
        source_version=datetime.fromtimestamp(modified, timezone.utc),
        seen_on=datetime.fromtimestamp(row.get("last_image_t") or created, timezone.utc).date(),
        ingredients_text=(cleaned := _label_text(ingredients)),
        ingredients_lang=language if cleaned else None,
        package_unit=unit if (unit := row.get("product_quantity_unit")) in _PACKAGE_UNITS else None,
        nutrition=_nutrition(row.get("nutriments")),
    )
