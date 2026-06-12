import re
from collections.abc import Mapping
from math import isfinite

from pydantic import ValidationError

from app.modules.places.places_schemas import (
    ExternalPlacePhoto,
    ExternalPlaceResult,
    MAX_RAW_PROVIDER_PAYLOAD_JSON_CHARS,
    MAX_PROVIDER_PHOTOS,
    json_char_length,
    normalize_provider_categories,
    safe_provider_photo_name,
)
from app.modules.schema_validation import safe_phone_number_text, safe_public_http_url

MAX_OPENING_HOUR_LINES = 7
MAX_OPENING_HOUR_LINE_LENGTH = 160
CONTROL_TEXT_PATTERN = re.compile(r"[\x00-\x1f\x7f]+")
WHITESPACE_TEXT_PATTERN = re.compile(r"\s+")


def normalize_place_name(name: str) -> str:
    return re.sub(r"\s+", " ", name.casefold()).strip()


def _text(value: object) -> str | None:
    if isinstance(value, str):
        normalized = WHITESPACE_TEXT_PATTERN.sub(
            " ", CONTROL_TEXT_PATTERN.sub(" ", value)
        ).strip()
        if normalized:
            return normalized
    return None


def http_url_text(value: object) -> str | None:
    normalized = safe_public_http_url(value)
    return normalized if isinstance(normalized, str) else None


def _mapping(value: object) -> Mapping[str, object]:
    if isinstance(value, Mapping):
        return value
    return {}


def _list(value: object) -> list[object]:
    if isinstance(value, list):
        return value
    return []


def _number(value: object) -> float | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, int | float) and isfinite(value):
        return float(value)
    return None


def _integer(value: object) -> int | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    return None


def _bounded_number(value: object, *, low: float, high: float) -> float | None:
    number = _number(value)
    if number is None or number < low or number > high:
        return None
    return number


def _nonnegative_integer(value: object) -> int | None:
    integer = _integer(value)
    if integer is None or integer < 0:
        return None
    return integer


def _positive_integer(value: object) -> int | None:
    integer = _integer(value)
    if integer is None or integer < 1:
        return None
    return integer


def _address_component_value(component: Mapping[str, object], kind: str) -> str | None:
    types = component.get("types")
    if isinstance(types, list) and kind in types:
        return _text(component.get("shortText")) or _text(component.get("longText"))
    return None


def _city_and_country(raw: Mapping[str, object]) -> tuple[str | None, str | None]:
    city: str | None = None
    country: str | None = None
    for item in _list(raw.get("addressComponents")):
        component = _mapping(item)
        city = city or _address_component_value(component, "locality")
        city = city or _address_component_value(component, "administrative_area_level_2")
        country = country or _address_component_value(component, "country")
    return city, country


def safe_opening_hours(value: object) -> dict[str, object] | None:
    opening_hours = _mapping(value)
    normalized: dict[str, object] = {}
    open_now = opening_hours.get("openNow")
    if isinstance(open_now, bool):
        normalized["openNow"] = open_now
    for descriptions_key in ("weekdayDescriptions", "weekday_text"):
        weekday_lines = normalized_weekday_lines(opening_hours.get(descriptions_key))
        if weekday_lines:
            normalized["weekdayDescriptions"] = weekday_lines
            break
    return normalized or None


def normalized_weekday_lines(value: object) -> list[str]:
    lines: list[str] = []
    for item in _list(value):
        line = _text(item)
        if line is None or len(line) > MAX_OPENING_HOUR_LINE_LENGTH:
            continue
        lines.append(line)
        if len(lines) >= MAX_OPENING_HOUR_LINES:
            break
    return lines


def google_photo_attribution(photo: Mapping[str, object]) -> tuple[str | None, str | None]:
    for item in _list(photo.get("authorAttributions")):
        attribution = _mapping(item)
        display_name = _text(attribution.get("displayName"))
        attribution_uri = http_url_text(attribution.get("uri"))
        if display_name is not None or attribution_uri is not None:
            return display_name, attribution_uri
    return None, None


def provider_payload_snapshot(
    raw: Mapping[str, object],
    *,
    categories: list[str],
    opening_hours: dict[str, object] | None,
    photos: list[ExternalPlacePhoto],
) -> dict[str, object]:
    snapshot: dict[str, object] = {}
    add_snapshot_value(snapshot, "id", _text(raw.get("id")))
    display_name = _mapping(raw.get("displayName"))
    display_text = _text(display_name.get("text"))
    if display_text:
        add_snapshot_value(snapshot, "displayName", {"text": display_text[:300]})
    primary_type = normalize_provider_categories([raw.get("primaryType")])
    if primary_type:
        add_snapshot_value(snapshot, "primaryType", primary_type[0])
    if categories:
        add_snapshot_value(snapshot, "types", categories)
    rating = _bounded_number(raw.get("rating"), low=0, high=5)
    if rating is not None:
        add_snapshot_value(snapshot, "rating", rating)
    review_count = _nonnegative_integer(raw.get("userRatingCount"))
    if review_count is not None:
        add_snapshot_value(snapshot, "userRatingCount", review_count)
    for key in (
        "priceLevel",
        "formattedAddress",
        "businessStatus",
        "websiteUri",
        "nationalPhoneNumber",
        "internationalPhoneNumber",
    ):
        add_snapshot_value(snapshot, key, _text(raw.get(key)))
    if opening_hours is not None:
        add_snapshot_value(snapshot, "currentOpeningHours", opening_hours)
    if photos:
        add_snapshot_value(
            snapshot,
            "photos",
            [photo.model_dump(exclude_none=True) for photo in photos],
        )
    return snapshot


def add_snapshot_value(snapshot: dict[str, object], key: str, value: object | None) -> None:
    if value is None:
        return
    candidate = {**snapshot, key: value}
    if json_char_length(candidate) <= MAX_RAW_PROVIDER_PAYLOAD_JSON_CHARS:
        snapshot[key] = value


def google_place_to_external(raw: Mapping[str, object]) -> ExternalPlaceResult | None:
    display_name = _mapping(raw.get("displayName"))
    location = _mapping(raw.get("location"))
    name = _text(display_name.get("text"))
    provider_place_id = _text(raw.get("id"))
    latitude = _number(location.get("latitude"))
    longitude = _number(location.get("longitude"))
    if not name or not provider_place_id or latitude is None or longitude is None:
        return None
    if latitude < -90 or latitude > 90 or longitude < -180 or longitude > 180:
        return None

    categories = normalize_provider_categories(
        [
            item
            for item in _list(raw.get("types"))
            if isinstance(item, str) and not item.startswith("point_of_interest")
        ]
    )
    primary_type = _text(raw.get("primaryType"))
    if primary_type and primary_type not in categories:
        categories.insert(0, primary_type)
        categories = normalize_provider_categories(categories)

    city, country_code = _city_and_country(raw)
    photos: list[ExternalPlacePhoto] = []
    for photo in _list(raw.get("photos")):
        photo_map = _mapping(photo)
        photo_name = safe_provider_photo_name(photo_map.get("name"))
        if not photo_name:
            continue
        attribution, attribution_uri = google_photo_attribution(photo_map)
        photos.append(
            ExternalPlacePhoto(
                name=photo_name,
                width_px=_positive_integer(photo_map.get("widthPx")),
                height_px=_positive_integer(photo_map.get("heightPx")),
                attribution=attribution,
                attribution_uri=attribution_uri,
            )
        )
        if len(photos) >= MAX_PROVIDER_PHOTOS:
            break

    rating = _bounded_number(raw.get("rating"), low=0, high=5)
    review_count = _nonnegative_integer(raw.get("userRatingCount"))
    opening_hours = safe_opening_hours(
        raw.get("currentOpeningHours") or raw.get("regularOpeningHours")
    )
    try:
        return ExternalPlaceResult(
            provider="google_places",
            provider_place_id=provider_place_id,
            name=name,
            latitude=latitude,
            longitude=longitude,
            categories=categories,
            rating=rating,
            review_count=review_count,
            price_level=_text(raw.get("priceLevel")),
            address=_text(raw.get("formattedAddress")),
            country_code=country_code,
            city=city,
            opening_hours=opening_hours,
            photos=photos,
            website_uri=http_url_text(raw.get("websiteUri")),
            phone_number=safe_phone_number_text(raw.get("nationalPhoneNumber"))
            or safe_phone_number_text(raw.get("internationalPhoneNumber")),
            business_status=_text(raw.get("businessStatus")),
            raw_provider_payload=provider_payload_snapshot(
                raw,
                categories=categories,
                opening_hours=opening_hours,
                photos=photos,
            ),
        )
    except ValidationError:
        return None
