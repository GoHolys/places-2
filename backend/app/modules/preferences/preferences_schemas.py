from typing import Literal

from pydantic import Field, field_validator

from app.modules.schema_validation import (
    MAX_LANGUAGE_CODE_LENGTH,
    StrictModel,
    normalize_language_code as normalize_language_code_value,
    normalize_string_list,
)

Interest = Literal[
    "culture",
    "food",
    "nightlife",
    "nature",
    "hidden_gems",
    "shopping",
    "family",
    "romantic",
    "budget",
    "photo_spots",
]
BudgetPreference = Literal["free", "budget", "mid_range", "premium"]
WalkingPreference = Literal["nearby_only", "transit_ok", "taxi_ok"]
TravelPace = Literal["quick_stop", "half_day", "full_day"]
MAX_ACCESSIBILITY_NEEDS = 20
MAX_ACCESSIBILITY_KEY_LENGTH = 80
MAX_ACCESSIBILITY_VALUE_LENGTH = 500


class LanguageCodeModel(StrictModel):
    @field_validator("language_code", mode="before", check_fields=False)
    @classmethod
    def normalize_language_code(cls, value: object) -> object:
        return normalize_language_code_value(value)


class PreferencesResponse(LanguageCodeModel):
    interests: list[Interest] = Field(default_factory=list, max_length=12)
    budget_preference: BudgetPreference | None = None
    walking_preference: WalkingPreference | None = None
    travel_pace: TravelPace | None = None
    language_code: str = Field(default="en", min_length=2, max_length=MAX_LANGUAGE_CODE_LENGTH)
    accessibility_needs: dict[str, str] = Field(default_factory=dict)
    avoided_categories: list[str] = Field(default_factory=list, max_length=50)
    food_restrictions: list[str] = Field(default_factory=list, max_length=30)

    @field_validator("interests")
    @classmethod
    def dedupe_response_interests(cls, value: list[Interest]) -> list[Interest]:
        return dedupe_ordered(value)

    @field_validator("avoided_categories")
    @classmethod
    def normalize_response_avoided_categories(cls, value: list[str]) -> list[str]:
        return normalize_string_list(
            value,
            field_name="avoided_categories",
            max_item_length=80,
            unique=True,
        )

    @field_validator("food_restrictions")
    @classmethod
    def normalize_response_food_restrictions(cls, value: list[str]) -> list[str]:
        return normalize_string_list(
            value,
            field_name="food_restrictions",
            max_item_length=80,
            unique=True,
        )

    @field_validator("accessibility_needs")
    @classmethod
    def normalize_response_accessibility_needs(cls, value: dict[str, str]) -> dict[str, str]:
        return normalize_accessibility_needs(value)


class PreferencesUpdate(LanguageCodeModel):
    interests: list[Interest] = Field(default_factory=list, max_length=12)
    budget_preference: BudgetPreference | None = None
    walking_preference: WalkingPreference | None = None
    travel_pace: TravelPace | None = None
    language_code: str = Field(default="en", min_length=2, max_length=MAX_LANGUAGE_CODE_LENGTH)
    accessibility_needs: dict[str, str] = Field(default_factory=dict)
    avoided_categories: list[str] = Field(default_factory=list, max_length=50)
    food_restrictions: list[str] = Field(default_factory=list, max_length=30)

    @field_validator("interests")
    @classmethod
    def dedupe_interests(cls, value: list[Interest]) -> list[Interest]:
        return dedupe_ordered(value)

    @field_validator("avoided_categories")
    @classmethod
    def normalize_avoided_categories(cls, value: list[str]) -> list[str]:
        return normalize_string_list(
            value,
            field_name="avoided_categories",
            max_item_length=80,
            unique=True,
        )

    @field_validator("food_restrictions")
    @classmethod
    def normalize_food_restrictions(cls, value: list[str]) -> list[str]:
        return normalize_string_list(
            value,
            field_name="food_restrictions",
            max_item_length=80,
            unique=True,
        )

    @field_validator("accessibility_needs")
    @classmethod
    def normalize_accessibility_needs(cls, value: dict[str, str]) -> dict[str, str]:
        return normalize_accessibility_needs(value)


def normalize_accessibility_needs(value: dict[str, str]) -> dict[str, str]:
    if len(value) > MAX_ACCESSIBILITY_NEEDS:
        raise ValueError(f"accessibility_needs can include at most {MAX_ACCESSIBILITY_NEEDS} keys")
    normalized: dict[str, str] = {}
    for raw_key, raw_value in value.items():
        key = raw_key.strip()
        if not key:
            raise ValueError("accessibility_needs keys must not be blank")
        if len(key) > MAX_ACCESSIBILITY_KEY_LENGTH:
            raise ValueError(
                "accessibility_needs keys can include at most "
                f"{MAX_ACCESSIBILITY_KEY_LENGTH} characters"
            )
        normalized_value = raw_value.strip()
        if not normalized_value:
            continue
        if len(normalized_value) > MAX_ACCESSIBILITY_VALUE_LENGTH:
            raise ValueError(
                "accessibility_needs values can include at most "
                f"{MAX_ACCESSIBILITY_VALUE_LENGTH} characters"
            )
        if key in normalized:
            raise ValueError("accessibility_needs keys must be unique after trimming")
        normalized[key] = normalized_value
    return normalized


def dedupe_ordered(value: list[Interest]) -> list[Interest]:
    normalized: list[Interest] = []
    seen: set[str] = set()
    for interest in value:
        if interest in seen:
            continue
        seen.add(interest)
        normalized.append(interest)
    return normalized
