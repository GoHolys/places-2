import json
import re
from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import Field, field_validator

from app.modules.schema_validation import (
    MAX_HTTP_URL_LENGTH,
    MAX_LANGUAGE_CODE_LENGTH,
    StrictModel,
    normalize_country_code as normalize_country_code_value,
    normalize_http_url,
    normalize_language_code as normalize_language_code_value,
    normalize_public_http_url,
    normalize_string_list,
    strip_optional_string,
    strip_required_string,
)

PlaceProvider = Literal["google_places", "foursquare", "internal_curated"]
MAX_PROVIDER_CATEGORIES = 50
MAX_PROVIDER_INCLUDED_TYPES = 20
MAX_PROVIDER_CATEGORY_LENGTH = 80
PROVIDER_CATEGORY_PATTERN = re.compile(r"^[a-z0-9_]+$")
MAX_PROVIDER_PHOTOS = 20
MAX_PROVIDER_PHOTO_NAME_LENGTH = 512
MAX_PROVIDER_PHOTO_ATTRIBUTION_LENGTH = 500
PROVIDER_PHOTO_NAME_PATTERN = re.compile(r"^places/[^/\s?#]+/photos/[^/\s?#]+$")
MAX_OPENING_HOURS_JSON_CHARS = 8_000
MAX_RAW_PROVIDER_PAYLOAD_JSON_CHARS = 32_000
MAX_PROVIDER_PRICE_LEVEL_LENGTH = 80
MAX_PLACE_NAME_LENGTH = 300
MAX_PLACE_ADDRESS_LENGTH = 1000
MAX_EDITORIAL_TAGS = 40
MAX_EDITORIAL_TAG_LENGTH = 80
MAX_ENRICHMENT_LIST_ITEMS = 12
MAX_ENRICHMENT_BEST_FOR_LENGTH = 80
MAX_ENRICHMENT_PRACTICAL_NOTE_LENGTH = 240
MAX_ENRICHMENT_SUMMARY_LENGTH = 420
MAX_ENRICHMENT_TOURIST_APPEAL_LENGTH = 700
MAX_ENRICHMENT_BEST_TIME_LENGTH = 160
MAX_ENRICHMENT_ACCESSIBILITY_LENGTH = 1000
MAX_RECOMMENDATION_REASON_LENGTH = 300
PROVIDER_SEARCH_COORDINATE_DECIMALS = 5


class ExternalPlacePhoto(StrictModel):
    name: str = Field(min_length=1, max_length=MAX_PROVIDER_PHOTO_NAME_LENGTH)
    width_px: int | None = Field(default=None, ge=1)
    height_px: int | None = Field(default=None, ge=1)
    attribution: str | None = Field(default=None, max_length=MAX_PROVIDER_PHOTO_ATTRIBUTION_LENGTH)
    attribution_uri: str | None = Field(default=None, max_length=MAX_HTTP_URL_LENGTH)

    @field_validator("name", mode="before")
    @classmethod
    def normalize_name(cls, value: object) -> object:
        normalized = safe_provider_photo_name(value)
        if normalized is None:
            raise ValueError("photo name must be a Google Places photo resource name")
        return normalized

    @field_validator("attribution", mode="before")
    @classmethod
    def normalize_attribution(cls, value: object) -> object | None:
        normalized = strip_optional_string(value)
        if normalized is None or not isinstance(normalized, str):
            return normalized
        if len(normalized) > MAX_PROVIDER_PHOTO_ATTRIBUTION_LENGTH:
            return None
        return normalized

    @field_validator("attribution_uri", mode="before")
    @classmethod
    def normalize_attribution_uri(cls, value: object) -> object | None:
        return normalize_public_http_url(value, field_name="photo_attribution_uri")


class SearchNearbyPlacesInput(StrictModel):
    latitude: float = Field(ge=-90, le=90, allow_inf_nan=False)
    longitude: float = Field(ge=-180, le=180, allow_inf_nan=False)
    radius_meters: int = Field(ge=50, le=50000)
    included_types: list[str] = Field(default_factory=list, max_length=MAX_PROVIDER_INCLUDED_TYPES)
    language_code: str = Field(default="en", min_length=2, max_length=MAX_LANGUAGE_CODE_LENGTH)
    open_now: bool | None = None
    max_results: int = Field(default=20, ge=1, le=20)

    @field_validator("language_code", mode="before")
    @classmethod
    def normalize_language_code(cls, value: object) -> object:
        return normalize_language_code_value(value)

    @field_validator("included_types", mode="before")
    @classmethod
    def normalize_included_types(cls, value: object) -> object:
        return normalize_provider_type_list(value, max_items=MAX_PROVIDER_INCLUDED_TYPES)

    @field_validator("latitude", "longitude")
    @classmethod
    def round_coordinates(cls, value: float) -> float:
        return rounded_provider_search_coordinate(value)


class ExternalPlaceResult(StrictModel):
    provider: PlaceProvider
    provider_place_id: str = Field(min_length=1, max_length=500)
    name: str = Field(min_length=1, max_length=300)
    latitude: float = Field(ge=-90, le=90, allow_inf_nan=False)
    longitude: float = Field(ge=-180, le=180, allow_inf_nan=False)
    categories: list[str] = Field(default_factory=list, max_length=MAX_PROVIDER_CATEGORIES)
    rating: float | None = Field(default=None, ge=0, le=5, allow_inf_nan=False)
    review_count: int | None = Field(default=None, ge=0)
    price_level: str | None = Field(default=None, max_length=80)
    address: str | None = Field(default=None, max_length=1000)
    country_code: str | None = Field(default=None, min_length=2, max_length=2)
    city: str | None = Field(default=None, max_length=120)
    opening_hours: dict[str, object] | None = None
    photos: list[ExternalPlacePhoto] = Field(default_factory=list, max_length=MAX_PROVIDER_PHOTOS)
    website_uri: str | None = Field(default=None, max_length=MAX_HTTP_URL_LENGTH)
    phone_number: str | None = None
    business_status: str | None = Field(default=None, max_length=80)
    raw_provider_payload: dict[str, object]

    @field_validator("provider_place_id", mode="before")
    @classmethod
    def normalize_provider_place_id(cls, value: object) -> object:
        return strip_required_string(value, field_name="provider_place_id")

    @field_validator("name", mode="before")
    @classmethod
    def normalize_name(cls, value: object) -> object:
        return strip_required_string(value, field_name="name")

    @field_validator("categories", mode="before")
    @classmethod
    def normalize_categories(cls, value: object) -> object:
        return normalize_provider_categories(value)

    @field_validator("price_level", "address", "city", "business_status", mode="before")
    @classmethod
    def normalize_optional_provider_text(cls, value: object) -> object | None:
        return strip_optional_string(value)

    @field_validator("country_code", mode="before")
    @classmethod
    def normalize_country_code(cls, value: object) -> object | None:
        return normalize_country_code_value(value)

    @field_validator("website_uri", mode="before")
    @classmethod
    def normalize_website_uri(cls, value: object) -> object | None:
        return normalize_public_http_url(value, field_name="website_uri")

    @field_validator("opening_hours")
    @classmethod
    def bound_opening_hours(cls, value: dict[str, object] | None) -> dict[str, object] | None:
        if value is None:
            return None
        if json_char_length(value) > MAX_OPENING_HOURS_JSON_CHARS:
            raise ValueError(
                f"opening_hours can include at most {MAX_OPENING_HOURS_JSON_CHARS} JSON characters"
            )
        return value

    @field_validator("raw_provider_payload")
    @classmethod
    def bound_raw_provider_payload(cls, value: dict[str, object]) -> dict[str, object]:
        if json_char_length(value) > MAX_RAW_PROVIDER_PAYLOAD_JSON_CHARS:
            raise ValueError(
                "raw_provider_payload can include at most "
                f"{MAX_RAW_PROVIDER_PAYLOAD_JSON_CHARS} JSON characters"
            )
        return value


class PlacePhotoResponse(StrictModel):
    name: str = Field(min_length=1, max_length=MAX_PROVIDER_PHOTO_NAME_LENGTH)
    url: str = Field(max_length=MAX_HTTP_URL_LENGTH)
    width_px: int | None = Field(default=None, ge=1)
    height_px: int | None = Field(default=None, ge=1)
    attribution: str | None = Field(default=None, max_length=MAX_PROVIDER_PHOTO_ATTRIBUTION_LENGTH)
    attribution_uri: str | None = Field(default=None, max_length=MAX_HTTP_URL_LENGTH)

    @field_validator("name", mode="before")
    @classmethod
    def normalize_name(cls, value: object) -> object:
        normalized = safe_provider_photo_name(value)
        if normalized is None:
            raise ValueError("photo name must be a Google Places photo resource name")
        return normalized

    @field_validator("url", mode="before")
    @classmethod
    def normalize_url(cls, value: object) -> object:
        return normalize_http_url(value, field_name="photo_url")

    @field_validator("attribution_uri", mode="before")
    @classmethod
    def normalize_attribution_uri(cls, value: object) -> object | None:
        return normalize_public_http_url(value, field_name="photo_attribution_uri")


class PlaceSummaryResponse(StrictModel):
    place_id: UUID
    name: str = Field(min_length=1, max_length=MAX_PLACE_NAME_LENGTH)
    category_labels: list[str] = Field(default_factory=list, max_length=MAX_PROVIDER_CATEGORIES)
    latitude: float = Field(ge=-90, le=90, allow_inf_nan=False)
    longitude: float = Field(ge=-180, le=180, allow_inf_nan=False)
    distance_meters: int | None = Field(default=None, ge=0)
    rating: float | None = Field(default=None, ge=0, le=5, allow_inf_nan=False)
    review_count: int | None = Field(default=None, ge=0)
    price_level: str | None = Field(default=None, max_length=MAX_PROVIDER_PRICE_LEVEL_LENGTH)
    is_open_now: bool | None = None
    summary: str | None = Field(default=None, max_length=MAX_ENRICHMENT_SUMMARY_LENGTH)
    estimated_visit_minutes: int | None = Field(default=None, ge=10, le=480)
    practical_note: str | None = Field(
        default=None,
        max_length=MAX_ENRICHMENT_PRACTICAL_NOTE_LENGTH,
    )
    reason: str | None = Field(default=None, max_length=MAX_RECOMMENDATION_REASON_LENGTH)
    score: float | None = Field(default=None, ge=0, le=1, allow_inf_nan=False)
    photo_url: str | None = Field(default=None, max_length=MAX_HTTP_URL_LENGTH)
    photo_attribution: str | None = Field(
        default=None,
        max_length=MAX_PROVIDER_PHOTO_ATTRIBUTION_LENGTH,
    )
    photo_attribution_uri: str | None = Field(default=None, max_length=MAX_HTTP_URL_LENGTH)

    @field_validator("name", mode="before")
    @classmethod
    def normalize_name(cls, value: object) -> object:
        return strip_required_string(value, field_name="name")

    @field_validator("category_labels", mode="before")
    @classmethod
    def normalize_category_labels(cls, value: object) -> object:
        return normalize_provider_categories(value)

    @field_validator(
        "price_level",
        "summary",
        "practical_note",
        "reason",
        "photo_attribution",
        mode="before",
    )
    @classmethod
    def normalize_optional_text(cls, value: object) -> object | None:
        return strip_optional_string(value)

    @field_validator("photo_url", mode="before")
    @classmethod
    def normalize_photo_url(cls, value: object) -> object | None:
        return normalize_http_url(value, field_name="photo_url")

    @field_validator("photo_attribution_uri", mode="before")
    @classmethod
    def normalize_photo_attribution_uri(cls, value: object) -> object | None:
        return normalize_public_http_url(value, field_name="photo_attribution_uri")


class PlaceDetailResponse(StrictModel):
    place_id: UUID
    name: str = Field(min_length=1, max_length=MAX_PLACE_NAME_LENGTH)
    category_labels: list[str] = Field(default_factory=list, max_length=MAX_PROVIDER_CATEGORIES)
    address: str | None = Field(default=None, max_length=MAX_PLACE_ADDRESS_LENGTH)
    latitude: float = Field(ge=-90, le=90, allow_inf_nan=False)
    longitude: float = Field(ge=-180, le=180, allow_inf_nan=False)
    distance_meters: int | None = Field(default=None, ge=0)
    rating: float | None = Field(default=None, ge=0, le=5, allow_inf_nan=False)
    review_count: int | None = Field(default=None, ge=0)
    price_level: str | None = Field(default=None, max_length=MAX_PROVIDER_PRICE_LEVEL_LENGTH)
    opening_hours: dict[str, object] | None = None
    is_open_now: bool | None = None
    summary: str | None = Field(default=None, max_length=MAX_ENRICHMENT_SUMMARY_LENGTH)
    tourist_appeal: str | None = Field(
        default=None,
        max_length=MAX_ENRICHMENT_TOURIST_APPEAL_LENGTH,
    )
    best_for: list[str] = Field(default_factory=list, max_length=MAX_ENRICHMENT_LIST_ITEMS)
    best_time_to_visit: str | None = Field(
        default=None,
        max_length=MAX_ENRICHMENT_BEST_TIME_LENGTH,
    )
    estimated_visit_minutes: int | None = Field(default=None, ge=10, le=480)
    practical_notes: list[str] = Field(default_factory=list, max_length=MAX_ENRICHMENT_LIST_ITEMS)
    family_friendly: bool | None = None
    rainy_day_friendly: bool | None = None
    accessibility_notes: str | None = Field(
        default=None,
        max_length=MAX_ENRICHMENT_ACCESSIBILITY_LENGTH,
    )
    website_uri: str | None = Field(default=None, max_length=MAX_HTTP_URL_LENGTH)
    phone_number: str | None = None
    photos: list[PlacePhotoResponse] = Field(default_factory=list, max_length=MAX_PROVIDER_PHOTOS)
    nearby_related_places: list[PlaceSummaryResponse] = Field(default_factory=list, max_length=5)
    data_freshness_at: datetime

    @field_validator("name", mode="before")
    @classmethod
    def normalize_name(cls, value: object) -> object:
        return strip_required_string(value, field_name="name")

    @field_validator("category_labels", mode="before")
    @classmethod
    def normalize_category_labels(cls, value: object) -> object:
        return normalize_provider_categories(value)

    @field_validator(
        "summary",
        "tourist_appeal",
        "price_level",
        "address",
        "best_time_to_visit",
        "accessibility_notes",
        mode="before",
    )
    @classmethod
    def normalize_optional_text(cls, value: object) -> object | None:
        return strip_optional_string(value)

    @field_validator("website_uri", mode="before")
    @classmethod
    def normalize_website_uri(cls, value: object) -> object | None:
        return normalize_public_http_url(value, field_name="website_uri")

    @field_validator("best_for")
    @classmethod
    def normalize_best_for(cls, value: list[str]) -> list[str]:
        return normalize_string_list(
            value,
            field_name="best_for",
            max_item_length=MAX_ENRICHMENT_BEST_FOR_LENGTH,
            unique=True,
        )

    @field_validator("practical_notes")
    @classmethod
    def normalize_practical_notes(cls, value: list[str]) -> list[str]:
        return normalize_string_list(
            value,
            field_name="practical_notes",
            max_item_length=MAX_ENRICHMENT_PRACTICAL_NOTE_LENGTH,
        )


class AdminPlaceDetailResponse(PlaceDetailResponse):
    hidden_gem_score: float | None = Field(default=None, ge=0, le=1, allow_inf_nan=False)
    photo_spot_score: float | None = Field(default=None, ge=0, le=1, allow_inf_nan=False)
    moderation_status: Literal["approved", "hidden", "needs_review", "pending"]
    editorial_tags: list[str] = Field(default_factory=list, max_length=MAX_EDITORIAL_TAGS)
    tourist_quality_score: float | None = Field(default=None, ge=0, le=1, allow_inf_nan=False)
    safety_score: float | None = Field(default=None, ge=0, le=1, allow_inf_nan=False)

    @field_validator("editorial_tags")
    @classmethod
    def normalize_editorial_tags(cls, value: list[str]) -> list[str]:
        return normalize_string_list(
            value,
            field_name="editorial_tags",
            max_item_length=MAX_EDITORIAL_TAG_LENGTH,
            unique=True,
        )


class ReportPlaceRequest(StrictModel):
    reason: Literal[
        "wrong_hours",
        "closed",
        "wrong_location",
        "wrong_details",
        "unsafe_or_inappropriate",
        "duplicate",
        "other",
    ]
    description: str | None = Field(default=None, max_length=1000)

    @field_validator("description", mode="before")
    @classmethod
    def normalize_description(cls, value: object) -> object | None:
        return strip_optional_string(value)


class RefreshPlaceResponse(StrictModel):
    place_id: UUID
    data_freshness_at: datetime


def safe_provider_photo_name(value: object) -> str | None:
    normalized = strip_optional_string(value)
    if normalized is None or not isinstance(normalized, str):
        return None
    if len(normalized) > MAX_PROVIDER_PHOTO_NAME_LENGTH:
        return None
    if PROVIDER_PHOTO_NAME_PATTERN.fullmatch(normalized) is None:
        return None
    return normalized


def rounded_provider_search_coordinate(value: float) -> float:
    return round(value, PROVIDER_SEARCH_COORDINATE_DECIMALS)


def normalize_provider_categories(value: object) -> list[str]:
    return normalize_provider_type_list(value, max_items=MAX_PROVIDER_CATEGORIES)


def normalize_provider_type_list(value: object, *, max_items: int) -> list[str]:
    if not isinstance(value, list):
        return []
    normalized: list[str] = []
    seen: set[str] = set()
    for item in value:
        if not isinstance(item, str):
            continue
        category = re.sub(r"[^a-z0-9]+", "_", item.strip().casefold()).strip("_")
        category = re.sub(r"_+", "_", category)
        if (
            not category
            or len(category) > MAX_PROVIDER_CATEGORY_LENGTH
            or PROVIDER_CATEGORY_PATTERN.fullmatch(category) is None
            or category in seen
        ):
            continue
        normalized.append(category)
        seen.add(category)
        if len(normalized) >= max_items:
            break
    return normalized


def json_char_length(value: object) -> int:
    try:
        return len(json.dumps(value, separators=(",", ":"), sort_keys=True))
    except TypeError:
        return MAX_RAW_PROVIDER_PAYLOAD_JSON_CHARS + 1
