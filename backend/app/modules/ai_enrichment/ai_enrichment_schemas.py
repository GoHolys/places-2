import json
import re
from typing import Literal

from pydantic import Field, field_validator

from app.modules.schema_validation import StrictModel, normalize_string_list, strip_required_string
from app.modules.places.places_schemas import (
    MAX_OPENING_HOURS_JSON_CHARS,
    MAX_PLACE_ADDRESS_LENGTH,
    MAX_PLACE_NAME_LENGTH,
    MAX_PROVIDER_CATEGORIES,
    MAX_PROVIDER_PRICE_LEVEL_LENGTH,
    normalize_provider_categories,
)
from app.modules.places.normalizer import safe_opening_hours

MAX_AI_PROVIDER_FACTS_JSON_CHARS = 6_000
MAX_AI_PROVIDER_FACT_KEY_LENGTH = 80
AI_PROVIDER_FACT_KEY_PATTERN = re.compile(r"^[A-Za-z0-9_.-]+$")


class PlaceEnrichmentInput(StrictModel):
    name: str = Field(min_length=1, max_length=MAX_PLACE_NAME_LENGTH)
    categories: list[str] = Field(max_length=MAX_PROVIDER_CATEGORIES)
    address: str | None = Field(default=None, max_length=MAX_PLACE_ADDRESS_LENGTH)
    rating: float | None = Field(default=None, ge=0, le=5, allow_inf_nan=False)
    review_count: int | None = Field(default=None, ge=0)
    opening_hours: dict[str, object] | None = None
    price_level: str | None = Field(default=None, max_length=MAX_PROVIDER_PRICE_LEVEL_LENGTH)
    provider_facts: dict[str, object] = Field(default_factory=dict)

    @field_validator("name", mode="before")
    @classmethod
    def normalize_name(cls, value: object) -> object:
        return strip_required_string(value, field_name="name")

    @field_validator("categories", mode="before")
    @classmethod
    def normalize_categories(cls, value: object) -> object:
        return normalize_provider_categories(value)

    @field_validator("address", "price_level", mode="before")
    @classmethod
    def normalize_optional_text(cls, value: object) -> object | None:
        if value is None:
            return None
        if isinstance(value, str):
            stripped = value.strip()
            return stripped or None
        return value

    @field_validator("opening_hours", mode="before")
    @classmethod
    def normalize_opening_hours(cls, value: object) -> dict[str, object] | None:
        normalized = safe_opening_hours(value)
        if normalized is None:
            return None
        if json_char_length(normalized) > MAX_OPENING_HOURS_JSON_CHARS:
            raise ValueError(
                f"opening_hours can include at most {MAX_OPENING_HOURS_JSON_CHARS} JSON characters"
            )
        return normalized

    @field_validator("provider_facts")
    @classmethod
    def bound_provider_facts(cls, value: dict[str, object]) -> dict[str, object]:
        for key in value:
            if (
                not key
                or len(key) > MAX_AI_PROVIDER_FACT_KEY_LENGTH
                or AI_PROVIDER_FACT_KEY_PATTERN.fullmatch(key) is None
            ):
                raise ValueError(
                    "provider_facts keys can include only letters, numbers, dots, "
                    "underscores, or hyphens"
                )
        if json_char_length(value) > MAX_AI_PROVIDER_FACTS_JSON_CHARS:
            raise ValueError(
                f"provider_facts can include at most {MAX_AI_PROVIDER_FACTS_JSON_CHARS} "
                "JSON characters"
            )
        return value

    def source_field_names(self) -> set[str]:
        fields: set[str] = set()
        if self.name:
            fields.add("name")
        if self.categories:
            fields.add("categories")
        if self.address is not None:
            fields.add("address")
        if self.rating is not None:
            fields.add("rating")
        if self.review_count is not None:
            fields.add("review_count")
        if self.opening_hours is not None:
            fields.add("opening_hours")
        if self.price_level is not None:
            fields.add("price_level")
        for key in self.provider_facts:
            fields.add(f"provider_facts.{key}")
        return fields


class PlaceAiEnrichment(StrictModel):
    summary: str = Field(min_length=20, max_length=420)
    tourist_appeal: str = Field(min_length=20, max_length=700)
    best_for: list[str] = Field(default_factory=list, max_length=8)
    estimated_visit_minutes: int | None = Field(default=None, ge=10, le=480)
    practical_notes: list[str] = Field(default_factory=list, max_length=8)
    confidence: Literal["high", "medium", "low"]
    source_fields_used: list[str] = Field(default_factory=list, min_length=1, max_length=16)

    @field_validator("summary", "tourist_appeal", mode="before")
    @classmethod
    def normalize_required_text(cls, value: object) -> object:
        return strip_required_string(value, field_name="ai_text")

    @field_validator("best_for")
    @classmethod
    def normalize_best_for(cls, value: list[str]) -> list[str]:
        return normalize_string_list(value, field_name="best_for", max_item_length=80, unique=True)

    @field_validator("practical_notes")
    @classmethod
    def normalize_practical_notes(cls, value: list[str]) -> list[str]:
        return normalize_string_list(
            value,
            field_name="practical_notes",
            max_item_length=180,
        )

    @field_validator("source_fields_used")
    @classmethod
    def normalize_source_fields_used(cls, value: list[str]) -> list[str]:
        normalized = normalize_string_list(
            value,
            field_name="source_fields_used",
            max_item_length=120,
            unique=True,
        )
        if not normalized:
            raise ValueError("source_fields_used must include at least one source field")
        return normalized


def json_char_length(value: object) -> int:
    try:
        return len(json.dumps(value, separators=(",", ":"), sort_keys=True))
    except TypeError:
        return MAX_AI_PROVIDER_FACTS_JSON_CHARS + 1
