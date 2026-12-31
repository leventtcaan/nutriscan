"""Request validation and problem details for the analysis API."""
import base64
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from pydantic_core import PydanticCustomError

Grams = Annotated[float, Field(ge=0, le=100)]
ProductCategory = Annotated[str, Field(pattern=r"^[a-z]{2,3}:[^\s\x00-\x1f\x7f]+$", max_length=100)]
MAX_CONDITIONS = 10
ConditionId = Annotated[str, Field(pattern=r"^[a-z_]+$")]


class Nutrition(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)

    basis: Literal["per_100g", "per_100ml"]
    energy_kcal: Annotated[float, Field(ge=0)] | None = None
    sugars_g: Grams | None = None
    carbohydrate_g: Grams | None = None
    salt_g: Grams | None = None
    sodium_g: Annotated[float, Field(ge=0, le=40)] | None = None
    protein_g: Grams | None = None
    fat_g: Grams | None = None
    saturated_fat_g: Grams | None = None


def _unique(conditions):
    if len(set(conditions)) != len(conditions):
        raise PydanticCustomError("duplicate_conditions", "Conditions must be unique")
    return conditions


class AnalysisRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    ingredients_text: Annotated[str, Field(min_length=1, max_length=8000)]
    nutrition: Nutrition | None = None
    conditions: Annotated[list[ConditionId], Field(min_length=1, max_length=MAX_CONDITIONS, json_schema_extra={"uniqueItems": True})]
    locale: Literal["tr-TR"] = "tr-TR"
    explain: bool = True

    @field_validator("nutrition", mode="before", json_schema_input_type=Nutrition)
    @classmethod
    def nutrition_is_object(cls, value):
        if value is None:
            raise PydanticCustomError("model_type", "Expected a nutrition object")
        return value

    @field_validator("conditions")
    @classmethod
    def conditions_are_unique(cls, value):
        return _unique(value)


class AlternativesRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    category: ProductCategory
    conditions: Annotated[list[ConditionId], Field(min_length=1, max_length=MAX_CONDITIONS, json_schema_extra={"uniqueItems": True})]

    @field_validator("conditions")
    @classmethod
    def conditions_are_unique(cls, value):
        return _unique(value)


class ProductsRequest(BaseModel):
    """One of the two. No condition and no person: what a package is does not depend on who asks."""
    model_config = ConfigDict(extra="forbid", strict=True)

    barcode: Annotated[str, Field(pattern=r"^[0-9]{8,14}$")] | None = None
    front_text: Annotated[str, Field(min_length=2, max_length=2000)] | None = None

    @model_validator(mode="after")
    def exactly_one(self):
        if (self.barcode is None) == (self.front_text is None):
            raise PydanticCustomError("one_of", "Give either barcode or front_text")
        return self


_WORD_LIMITS = (8, 60)       # words in one request, letters in one word


class WordsRequest(BaseModel):
    """Words only: whatever else a caller sends, such as a condition, is refused."""
    model_config = ConfigDict(extra="forbid", strict=True)

    words: list[str]

    @field_validator("words")
    @classmethod
    def words_are_short(cls, value):
        most, longest = _WORD_LIMITS
        if not 1 <= len(value) <= most or any(len(word) > longest or not any(ch.isalpha() for ch in word) for word in value):
            raise PydanticCustomError("word_list", "One to eight short words")
        return value


MAX_PHOTOS, MAX_PHOTO_CHARACTERS = 5, 2_000_000


class PacksRequest(BaseModel):
    """Photos of one package. Nothing about a person: a condition or a name is refused."""
    model_config = ConfigDict(extra="forbid", strict=True)

    photos: Annotated[list[Annotated[str, Field(max_length=MAX_PHOTO_CHARACTERS)]], Field(min_length=1, max_length=MAX_PHOTOS)]
    barcode: Annotated[str, Field(pattern=r"^[0-9]{8,14}$")] | None = None

    @field_validator("photos")
    @classmethod
    def photos_are_jpeg(cls, value):
        for photo in value:
            try:
                start = base64.b64decode(photo, validate=True)[:3]
            except ValueError:
                start = b""
            if start != b"\xff\xd8\xff":
                raise PydanticCustomError("jpeg", "Expected base64 JPEG photos")
        return value


class ListsRequest(BaseModel):
    """One product by its name. Nothing about a person or what they scanned: anything else is refused."""
    model_config = ConfigDict(extra="forbid", strict=True)

    name: Annotated[str, Field(min_length=2, max_length=120)]
    brand: Annotated[str, Field(max_length=120)] | None = None

    @field_validator("name")
    @classmethod
    def name_has_letters(cls, value):
        if not any(ch.isalpha() for ch in value):
            raise PydanticCustomError("product_name", "Expected the name of a product")
        return value


class Problem(BaseModel):
    type: str = "about:blank"
    title: str
    status: int
    detail: str
