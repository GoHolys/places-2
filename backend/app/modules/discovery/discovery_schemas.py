import re
from typing import Literal

from pydantic import Field, field_validator

from app.modules.places.places_schemas import PlaceSummaryResponse
from app.modules.schema_validation import (
    MAX_ANONYMOUS_SESSION_ID_LENGTH,
    MAX_LANGUAGE_CODE_LENGTH,
    StrictModel,
    normalize_anonymous_session_id as normalize_anonymous_session_id_value,
    normalize_language_code as normalize_language_code_value,
    normalize_string_list,
)

MAX_DISCOVERY_CATEGORIES = 12
MAX_DISCOVERY_RESULTS = 50
DISCOVERY_COORDINATE_DECIMALS = 5


class DiscoveryFilters(StrictModel):
    open_now: bool | None = None
    categories: list[str] = Field(default_factory=list, max_length=MAX_DISCOVERY_CATEGORIES)
    budget: Literal["free", "budget", "mid_range", "premium"] | None = None
    min_rating: float | None = Field(default=None, ge=0, le=5, allow_inf_nan=False)
    walkable: bool | None = None

    @field_validator("categories")
    @classmethod
    def normalize_categories(cls, value: list[str]) -> list[str]:
        normalized = normalize_string_list(
            value,
            field_name="categories",
            max_item_length=80,
            unique=False,
        )
        canonical: list[str] = []
        seen: set[str] = set()
        for category in normalized:
            slug = re.sub(r"[^a-z0-9]+", "_", category.casefold()).strip("_")
            slug = re.sub(r"_+", "_", slug)
            if not slug or slug in seen:
                continue
            seen.add(slug)
            canonical.append(slug)
        if len(canonical) > MAX_DISCOVERY_CATEGORIES:
            raise ValueError(f"categories can include at most {MAX_DISCOVERY_CATEGORIES} items")
        return sorted(canonical)

    @field_validator("open_now", "walkable")
    @classmethod
    def normalize_inactive_boolean_filters(cls, value: bool | None) -> bool | None:
        return True if value is True else None


class DiscoveryNearbyRequest(StrictModel):
    latitude: float = Field(ge=-90, le=90, allow_inf_nan=False)
    longitude: float = Field(ge=-180, le=180, allow_inf_nan=False)
    radius_meters: int = Field(default=2500, ge=100, le=50000)
    filters: DiscoveryFilters = Field(default_factory=DiscoveryFilters)
    limit: int = Field(default=30, ge=1, le=50)
    language_code: str = Field(default="en", min_length=2, max_length=MAX_LANGUAGE_CODE_LENGTH)
    anonymous_session_id: str | None = Field(
        default=None,
        max_length=MAX_ANONYMOUS_SESSION_ID_LENGTH,
    )

    @field_validator("anonymous_session_id", mode="before")
    @classmethod
    def normalize_anonymous_session_id(cls, value: object) -> object | None:
        return normalize_anonymous_session_id_value(value)

    @field_validator("language_code", mode="before")
    @classmethod
    def normalize_language_code(cls, value: object) -> object:
        return normalize_language_code_value(value)

    @field_validator("latitude", "longitude")
    @classmethod
    def round_coordinates(cls, value: float) -> float:
        return rounded_discovery_coordinate(value)


class DiscoveryNearbyResponse(StrictModel):
    results: list[PlaceSummaryResponse] = Field(max_length=MAX_DISCOVERY_RESULTS)
    source: Literal["cache", "database", "database_provider_refreshed"]
    stale: bool = False


def rounded_discovery_coordinate(value: float) -> float:
    return round(value, DISCOVERY_COORDINATE_DECIMALS)
