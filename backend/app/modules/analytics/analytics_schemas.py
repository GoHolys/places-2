from math import isfinite
from typing import Literal
from uuid import UUID

from pydantic import Field, field_validator, model_validator

from app.modules.schema_validation import (
    MAX_ANONYMOUS_SESSION_ID_LENGTH,
    StrictModel,
    normalize_anonymous_session_id as normalize_anonymous_session_id_value,
    validate_analytics_metadata,
)

ANALYTICS_COORDINATE_DECIMALS = 3
MIN_RATING_EVENT_VALUE = 1
MAX_RATING_EVENT_VALUE = 5
MIN_PLACE_DETAIL_TIME_SPENT_SECONDS = 1
MAX_PLACE_DETAIL_TIME_SPENT_SECONDS = 3 * 60
EventType = Literal[
    "impression",
    "open_details",
    "save",
    "unsave",
    "directions_tap",
    "share",
    "skip",
    "report",
    "rating_submitted",
    "filter_selected",
    "location_permission_granted",
    "location_permission_denied",
    "location_unavailable",
    "manual_location_search",
    "route_directions_opened",
    "preference_onboarding_completed",
    "preference_onboarding_dismissed",
    "discovery_success",
    "discovery_failure",
    "place_detail_time_spent",
]
GLOBAL_ONLY_EVENT_TYPES = {
    "filter_selected",
    "location_permission_granted",
    "location_permission_denied",
    "location_unavailable",
    "manual_location_search",
    "route_directions_opened",
    "preference_onboarding_completed",
    "preference_onboarding_dismissed",
    "discovery_success",
    "discovery_failure",
}


class PlaceEventRequest(StrictModel):
    place_id: UUID | None = None
    event_type: EventType
    anonymous_session_id: str | None = Field(
        default=None,
        max_length=MAX_ANONYMOUS_SESSION_ID_LENGTH,
    )
    latitude: float | None = Field(default=None, ge=-90, le=90, allow_inf_nan=False)
    longitude: float | None = Field(default=None, ge=-180, le=180, allow_inf_nan=False)
    metadata: dict[str, object] = Field(default_factory=dict)

    @field_validator("anonymous_session_id", mode="before")
    @classmethod
    def normalize_anonymous_session_id(cls, value: object) -> object | None:
        return normalize_anonymous_session_id_value(value)

    @field_validator("metadata")
    @classmethod
    def validate_metadata(cls, value: dict[str, object]) -> dict[str, object]:
        return validate_analytics_metadata(value)

    @field_validator("latitude", "longitude")
    @classmethod
    def round_event_coordinates(cls, value: float | None) -> float | None:
        return rounded_event_coordinate(value)

    @model_validator(mode="after")
    def validate_place_id_scope(self) -> "PlaceEventRequest":
        if self.event_type in GLOBAL_ONLY_EVENT_TYPES:
            if self.place_id is not None:
                raise ValueError(f"{self.event_type} events must not include place_id")
            if self.latitude is not None or self.longitude is not None:
                raise ValueError(f"{self.event_type} events must not include coordinates")
        elif self.place_id is None:
            raise ValueError(f"{self.event_type} events must include place_id")
        elif (self.latitude is None) != (self.longitude is None):
            raise ValueError(f"{self.event_type} events must include both coordinates or neither")
        validate_event_metadata_scope(self.event_type, self.metadata)
        return self


def rounded_event_coordinate(value: float | None) -> float | None:
    if value is None:
        return None
    return round(value, ANALYTICS_COORDINATE_DECIMALS)


def validate_event_metadata_scope(event_type: EventType, metadata: dict[str, object]) -> None:
    if event_type == "rating_submitted":
        rating = metadata.get("rating")
        if not is_bounded_metadata_number(
            rating,
            min_value=MIN_RATING_EVENT_VALUE,
            max_value=MAX_RATING_EVENT_VALUE,
        ):
            raise ValueError("rating_submitted events require rating metadata between 1 and 5")
    if event_type == "place_detail_time_spent":
        duration_seconds = metadata.get("duration_seconds")
        if not is_bounded_metadata_number(
            duration_seconds,
            min_value=MIN_PLACE_DETAIL_TIME_SPENT_SECONDS,
            max_value=MAX_PLACE_DETAIL_TIME_SPENT_SECONDS,
        ):
            raise ValueError(
                "place_detail_time_spent events require duration_seconds metadata between "
                "1 and 180"
            )


def is_bounded_metadata_number(value: object, *, min_value: float, max_value: float) -> bool:
    return (
        not isinstance(value, bool)
        and isinstance(value, int | float)
        and isfinite(value)
        and min_value <= float(value) <= max_value
    )
