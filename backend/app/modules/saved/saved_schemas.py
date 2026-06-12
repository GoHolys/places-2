import re
from uuid import UUID

from pydantic import Field, field_validator

from app.modules.places.places_schemas import PlaceSummaryResponse
from app.modules.schema_validation import StrictModel, strip_required_string

MAX_COLLECTION_NAME_LENGTH = 80
MAX_SAVED_PLACES_RESPONSE_ITEMS = 200
COLLECTION_NAME_PATTERN = r"^[a-z0-9]+(_[a-z0-9]+)*$"


class SavePlaceRequest(StrictModel):
    place_id: UUID
    collection_name: str = Field(
        default="want_to_visit",
        min_length=1,
        max_length=MAX_COLLECTION_NAME_LENGTH,
        pattern=COLLECTION_NAME_PATTERN,
    )

    @field_validator("collection_name", mode="before")
    @classmethod
    def normalize_collection_name(cls, value: object) -> object:
        return normalize_collection_name(value)


class SavedPlaceSummaryResponse(PlaceSummaryResponse):
    collection_name: str = Field(
        min_length=1,
        max_length=MAX_COLLECTION_NAME_LENGTH,
        pattern=COLLECTION_NAME_PATTERN,
    )


class SavedPlacesResponse(StrictModel):
    results: list[SavedPlaceSummaryResponse] = Field(max_length=MAX_SAVED_PLACES_RESPONSE_ITEMS)


def normalize_collection_name(value: object) -> object:
    normalized = strip_required_string(value, field_name="collection_name")
    if not isinstance(normalized, str):
        return normalized
    collection_name = re.sub(r"[^a-z0-9]+", "_", normalized.lower()).strip("_")
    collection_name = re.sub(r"_+", "_", collection_name)
    if not collection_name:
        raise ValueError("collection_name must include at least one letter or digit")
    if len(collection_name) > MAX_COLLECTION_NAME_LENGTH:
        raise ValueError(
            f"collection_name can include at most {MAX_COLLECTION_NAME_LENGTH} characters"
        )
    return collection_name
