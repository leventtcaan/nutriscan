"""Request validation and problem details for the analysis API."""
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator
from pydantic_core import PydanticCustomError

Grams = Annotated[float, Field(ge=0, le=100)]
ProductCategory = Annotated[str, Field(pattern=r"^[a-z]{2,3}:[^\s\x00-\x1f\x7f]+$", max_length=100)]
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
    conditions: Annotated[list[ConditionId], Field(min_length=1, max_length=10, json_schema_extra={"uniqueItems": True})]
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
    conditions: Annotated[list[ConditionId], Field(min_length=1, max_length=10, json_schema_extra={"uniqueItems": True})]

    @field_validator("conditions")
    @classmethod
    def conditions_are_unique(cls, value):
        return _unique(value)


class Problem(BaseModel):
    type: str = "about:blank"
    title: str
    status: int
    detail: str


class OcrRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    image_base64: str


class OcrBox(BaseModel):
    x: Annotated[float, Field(ge=0, le=1)]
    y: Annotated[float, Field(ge=0, le=1)]
    width: Annotated[float, Field(gt=0, le=1)]
    height: Annotated[float, Field(gt=0, le=1)]


class OcrWord(BaseModel):
    text: str
    box: OcrBox


class OcrLine(OcrWord):
    confidence: Annotated[float, Field(ge=0, le=1)]
    words: list[OcrWord]


class OcrResponse(BaseModel):
    text: str
    width: Annotated[int, Field(ge=0)]
    height: Annotated[int, Field(ge=0)]
    lines: list[OcrLine]
