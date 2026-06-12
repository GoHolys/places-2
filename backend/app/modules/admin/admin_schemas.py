import re
from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import Field, field_validator, model_validator

from app.core.rate_limits import safe_client_identifier
from app.modules.admin.audit_metadata import normalize_audit_metadata, normalize_audit_text
from app.modules.places.places_schemas import (
    AdminPlaceDetailResponse,
    MAX_PROVIDER_CATEGORIES,
    normalize_provider_categories,
    PlaceProvider,
)
from app.modules.schema_validation import (
    StrictModel,
    strip_optional_string,
    strip_required_string,
    normalize_string_list,
)

MAX_PLACE_NAME_LENGTH = 300
MAX_ADMIN_CITY_FILTER_LENGTH = 120
MAX_ADMIN_CATEGORY_FILTER_LENGTH = 80
MAX_PROVIDER_PLACE_ID_LENGTH = 500
MAX_AUDIT_ACTION_LENGTH = 120
MAX_AUDIT_ENTITY_TYPE_LENGTH = 80
MAX_AUDIT_IP_ADDRESS_LENGTH = 45
MAX_AUDIT_USER_AGENT_LENGTH = 512
MAX_ADMIN_PLACE_LIST_ITEMS = 100
MAX_ADMIN_REPORTS = 100
MAX_ADMIN_TRENDING_PLACES = 100
MAX_ADMIN_STALE_PROVIDER_PLACES = 100
MAX_ADMIN_AUDIT_LOGS = 250
AUDIT_ACTION_PATTERN = re.compile(r"^[a-z][a-z0-9_]*(\.[a-z0-9_]+)*$")
AUDIT_ENTITY_TYPE_PATTERN = re.compile(r"^[a-z][a-z0-9_]*$")

ModerationStatusValue = Literal["approved", "hidden", "needs_review", "pending"]
ReportStatusValue = Literal["open", "resolved", "rejected"]
ReportReasonValue = Literal[
    "wrong_hours",
    "closed",
    "wrong_location",
    "wrong_details",
    "unsafe_or_inappropriate",
    "duplicate",
    "other",
]


class AdminPlaceListResponse(StrictModel):
    results: list[AdminPlaceDetailResponse] = Field(max_length=MAX_ADMIN_PLACE_LIST_ITEMS)


class AdminPlaceFilters(StrictModel):
    status: ModerationStatusValue | None = None
    city: str | None = Field(default=None, max_length=MAX_ADMIN_CITY_FILTER_LENGTH)
    category: str | None = Field(default=None, max_length=MAX_ADMIN_CATEGORY_FILTER_LENGTH)

    @field_validator("city", mode="before")
    @classmethod
    def normalize_city_filter(cls, value: object) -> object | None:
        return strip_optional_string(value)

    @field_validator("category", mode="before")
    @classmethod
    def normalize_category_filter(cls, value: object) -> object | None:
        normalized = strip_optional_string(value)
        if normalized is None or not isinstance(normalized, str):
            return normalized
        category = re.sub(r"[^a-z0-9]+", "_", normalized.casefold()).strip("_")
        category = re.sub(r"_+", "_", category)
        return category or None


class ModerationUpdateRequest(StrictModel):
    moderation_status: ModerationStatusValue


class EnrichmentUpdateRequest(StrictModel):
    place_id: UUID
    summary: str | None = Field(default=None, max_length=420)
    tourist_appeal: str | None = Field(default=None, max_length=700)
    best_for: list[str] = Field(default_factory=list, max_length=12)
    practical_notes: list[str] = Field(default_factory=list, max_length=12)
    estimated_visit_minutes: int | None = Field(default=None, ge=10, le=480)
    best_time_to_visit: str | None = Field(default=None, max_length=160)
    hidden_gem_score: float | None = Field(default=None, ge=0, le=1, allow_inf_nan=False)
    photo_spot_score: float | None = Field(default=None, ge=0, le=1, allow_inf_nan=False)
    family_friendly: bool | None = None
    rainy_day_friendly: bool | None = None
    accessibility_notes: str | None = Field(default=None, max_length=1000)

    @field_validator("summary", "tourist_appeal", "best_time_to_visit", mode="before")
    @classmethod
    def normalize_optional_text(cls, value: object) -> object | None:
        return strip_optional_string(value)

    @field_validator("accessibility_notes", mode="before")
    @classmethod
    def normalize_accessibility_notes(cls, value: object) -> object | None:
        return strip_optional_string(value)

    @field_validator("best_for")
    @classmethod
    def normalize_best_for(cls, value: list[str]) -> list[str]:
        return normalize_string_list(
            value,
            field_name="best_for",
            max_item_length=80,
            unique=True,
        )

    @field_validator("practical_notes")
    @classmethod
    def normalize_practical_notes(cls, value: list[str]) -> list[str]:
        return normalize_string_list(
            value,
            field_name="practical_notes",
            max_item_length=240,
        )


class PlaceMetadataUpdateRequest(StrictModel):
    editorial_tags: list[str] = Field(default_factory=list, max_length=40)
    tourist_quality_score: float | None = Field(default=None, ge=0, le=1, allow_inf_nan=False)
    safety_score: float | None = Field(default=None, ge=0, le=1, allow_inf_nan=False)

    @field_validator("editorial_tags")
    @classmethod
    def normalize_editorial_tags(cls, value: list[str]) -> list[str]:
        return normalize_string_list(
            value,
            field_name="editorial_tags",
            max_item_length=80,
            unique=True,
        )


class ReportResponse(StrictModel):
    id: UUID
    place_id: UUID
    place_name: str | None = Field(default=None, max_length=300)
    place_moderation_status: ModerationStatusValue | None = None
    reason: ReportReasonValue
    description: str | None = Field(default=None, max_length=1000)
    status: ReportStatusValue

    @field_validator("place_name", "description", mode="before")
    @classmethod
    def normalize_optional_text(cls, value: object) -> object | None:
        return strip_optional_string(value)


class ReportsResponse(StrictModel):
    results: list[ReportResponse] = Field(max_length=MAX_ADMIN_REPORTS)


class ReportStatusUpdateRequest(StrictModel):
    status: ReportStatusValue


class QualityMetricsResponse(StrictModel):
    open_reports: int = Field(ge=0)
    needs_review_places: int = Field(ge=0)
    hidden_places: int = Field(ge=0)
    stale_provider_places: int = Field(ge=0)
    trending_places: int = Field(ge=0)
    google_places_calls_today: int = Field(ge=0)
    google_places_daily_call_limit: int | None = Field(default=None, ge=1)
    google_places_calls_remaining_today: int | None = Field(default=None, ge=0)

    @model_validator(mode="after")
    def validate_provider_budget_consistency(self) -> "QualityMetricsResponse":
        if self.google_places_daily_call_limit is None:
            if self.google_places_calls_remaining_today is not None:
                raise ValueError(
                    "google_places_calls_remaining_today requires "
                    "google_places_daily_call_limit"
                )
            return self
        if (
            self.google_places_calls_remaining_today is not None
            and self.google_places_calls_remaining_today
            > self.google_places_daily_call_limit
        ):
            raise ValueError(
                "google_places_calls_remaining_today cannot exceed "
                "google_places_daily_call_limit"
            )
        return self


class TrendingPlaceResponse(StrictModel):
    place_id: UUID
    name: str = Field(min_length=1, max_length=MAX_PLACE_NAME_LENGTH)
    city: str | None = Field(default=None, max_length=MAX_ADMIN_CITY_FILTER_LENGTH)
    categories: list[str] = Field(default_factory=list, max_length=MAX_PROVIDER_CATEGORIES)
    moderation_status: ModerationStatusValue
    score_24h: float = Field(ge=0, allow_inf_nan=False)
    score_7d: float = Field(ge=0, allow_inf_nan=False)
    score_30d: float = Field(ge=0, allow_inf_nan=False)
    computed_at: datetime
    data_freshness_at: datetime

    @field_validator("name", mode="before")
    @classmethod
    def normalize_name(cls, value: object) -> object:
        return strip_required_string(value, field_name="name")

    @field_validator("city", mode="before")
    @classmethod
    def normalize_city(cls, value: object) -> object | None:
        return strip_optional_string(value)

    @field_validator("categories", mode="before")
    @classmethod
    def normalize_categories(cls, value: object) -> object:
        return normalize_provider_categories(value)


class TrendingPlacesResponse(StrictModel):
    results: list[TrendingPlaceResponse] = Field(max_length=MAX_ADMIN_TRENDING_PLACES)


class StaleProviderPlaceResponse(StrictModel):
    place_id: UUID
    name: str = Field(min_length=1, max_length=MAX_PLACE_NAME_LENGTH)
    city: str | None = Field(default=None, max_length=MAX_ADMIN_CITY_FILTER_LENGTH)
    provider_primary: PlaceProvider
    provider_place_id: str = Field(min_length=1, max_length=MAX_PROVIDER_PLACE_ID_LENGTH)
    data_freshness_at: datetime

    @field_validator("name", "provider_place_id", mode="before")
    @classmethod
    def normalize_required_text(cls, value: object) -> object:
        return strip_required_string(value, field_name="provider_text")

    @field_validator("city", mode="before")
    @classmethod
    def normalize_city(cls, value: object) -> object | None:
        return strip_optional_string(value)


class StaleProviderPlacesResponse(StrictModel):
    results: list[StaleProviderPlaceResponse] = Field(
        max_length=MAX_ADMIN_STALE_PROVIDER_PLACES,
    )


class AuditLogResponse(StrictModel):
    id: UUID
    actor_user_id: UUID | None
    action: str = Field(min_length=1, max_length=MAX_AUDIT_ACTION_LENGTH)
    entity_type: str = Field(min_length=1, max_length=MAX_AUDIT_ENTITY_TYPE_LENGTH)
    entity_id: UUID | None
    metadata: dict[str, object]
    ip_address: str | None = Field(default=None, max_length=MAX_AUDIT_IP_ADDRESS_LENGTH)
    user_agent: str | None = Field(default=None, max_length=MAX_AUDIT_USER_AGENT_LENGTH)
    created_at: datetime

    @field_validator("action", mode="before")
    @classmethod
    def normalize_action(cls, value: object) -> object:
        normalized = strip_required_string(value, field_name="action")
        if isinstance(normalized, str) and AUDIT_ACTION_PATTERN.fullmatch(normalized) is None:
            raise ValueError("action must be a dotted lowercase audit action")
        return normalized

    @field_validator("entity_type", mode="before")
    @classmethod
    def normalize_entity_type(cls, value: object) -> object:
        normalized = strip_required_string(value, field_name="entity_type")
        if (
            isinstance(normalized, str)
            and AUDIT_ENTITY_TYPE_PATTERN.fullmatch(normalized) is None
        ):
            raise ValueError("entity_type must be a lowercase audit entity")
        return normalized

    @field_validator("metadata", mode="before")
    @classmethod
    def normalize_metadata(cls, value: object) -> dict[str, object]:
        return normalize_audit_metadata(value)

    @field_validator("ip_address", mode="before")
    @classmethod
    def normalize_ip_address(cls, value: object) -> object | None:
        normalized = strip_optional_string(value)
        if normalized is None:
            return None
        safe_ip_address = safe_client_identifier(normalized)
        if safe_ip_address is None:
            raise ValueError("ip_address must be a valid IP address")
        return safe_ip_address

    @field_validator("user_agent", mode="before")
    @classmethod
    def normalize_optional_context(cls, value: object) -> object | None:
        return normalize_audit_text(value)


class AuditLogsResponse(StrictModel):
    results: list[AuditLogResponse] = Field(max_length=MAX_ADMIN_AUDIT_LOGS)
