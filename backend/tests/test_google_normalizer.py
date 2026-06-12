import json

import pytest
from pydantic import ValidationError

from app.modules.places.normalizer import google_place_to_external, normalize_place_name
from app.modules.places.places_schemas import (
    ExternalPlacePhoto,
    ExternalPlaceResult,
    MAX_RAW_PROVIDER_PAYLOAD_JSON_CHARS,
    SearchNearbyPlacesInput,
)


def test_google_place_to_external_uses_provider_facts() -> None:
    raw = {
        "id": "ChIJN1t_tDeuEmsRUsoyG83frY4",
        "displayName": {"text": "Tel Aviv Museum of Art"},
        "location": {"latitude": 32.0776, "longitude": 34.7868},
        "primaryType": "museum",
        "types": ["museum", "tourist_attraction", "point_of_interest"],
        "rating": 4.6,
        "userRatingCount": 8542,
        "formattedAddress": "27 Sderot Sha'ul HaMelech, Tel Aviv-Yafo",
        "priceLevel": "PRICE_LEVEL_MODERATE",
        "businessStatus": "OPERATIONAL",
        "currentOpeningHours": {
            "openNow": True,
            "weekdayDescriptions": [" Monday: 10:00 AM - 6:00 PM "],
        },
        "photos": [
            {
                "name": "places/place-ref/photos/photo-ref",
                "widthPx": 1200,
                "heightPx": 800,
                "authorAttributions": [
                    {
                        "displayName": "Museum photographer",
                        "uri": "https://example.com/photographer",
                    }
                ],
            }
        ],
        "addressComponents": [
            {"longText": "Tel Aviv-Yafo", "shortText": "Tel Aviv-Yafo", "types": ["locality"]},
            {"longText": "Israel", "shortText": "IL", "types": ["country"]},
        ],
    }

    result = google_place_to_external(raw)

    assert result is not None
    assert result.provider == "google_places"
    assert result.provider_place_id == raw["id"]
    assert result.name == "Tel Aviv Museum of Art"
    assert result.categories[:2] == ["museum", "tourist_attraction"]
    assert result.city == "Tel Aviv-Yafo"
    assert result.country_code == "IL"
    assert result.opening_hours == {
        "openNow": True,
        "weekdayDescriptions": ["Monday: 10:00 AM - 6:00 PM"],
    }
    assert result.photos[0].name == "places/place-ref/photos/photo-ref"
    assert result.photos[0].attribution == "Museum photographer"
    assert result.photos[0].attribution_uri == "https://example.com/photographer"
    assert "reviews" not in result.raw_provider_payload


def test_google_place_to_external_uses_bounded_provider_snapshot() -> None:
    raw = {
        "id": "place-id",
        "displayName": {"text": "Museum"},
        "location": {"latitude": 32.0776, "longitude": 34.7868},
        "types": ["museum"],
        "rating": 4.6,
        "userRatingCount": 120,
        "formattedAddress": "1 Museum Way",
        "currentOpeningHours": {
            "openNow": True,
            "weekdayDescriptions": [
                "Monday: 10:00 AM - 6:00 PM",
                "x" * 200,
            ],
            "periods": [{"blob": "x" * 20_000}],
        },
        "photos": [
            {"name": "places/place-ref/photos/photo-ref", "widthPx": 1200, "heightPx": 800}
        ],
        "reviews": [{"text": {"text": "x" * 20_000}}],
        "unexpectedBlob": "x" * 20_000,
    }

    result = google_place_to_external(raw)

    assert result is not None
    assert result.opening_hours == {
        "openNow": True,
        "weekdayDescriptions": ["Monday: 10:00 AM - 6:00 PM"],
    }
    assert result.raw_provider_payload["id"] == "place-id"
    assert result.raw_provider_payload["displayName"] == {"text": "Museum"}
    assert result.raw_provider_payload["types"] == ["museum"]
    assert "reviews" not in result.raw_provider_payload
    assert "unexpectedBlob" not in result.raw_provider_payload
    assert json_payload_length(result.raw_provider_payload) <= MAX_RAW_PROVIDER_PAYLOAD_JSON_CHARS


def test_normalize_place_name_collapses_case_and_whitespace() -> None:
    assert normalize_place_name("  Tel   Aviv Museum  ") == "tel aviv museum"


def test_google_place_to_external_rejects_boolean_coordinates() -> None:
    raw = {
        "id": "place-id",
        "displayName": {"text": "Invalid Coordinate Place"},
        "location": {"latitude": True, "longitude": 34.7868},
        "types": ["museum"],
    }

    assert google_place_to_external(raw) is None


def test_google_place_to_external_rejects_out_of_range_coordinates() -> None:
    raw = {
        "id": "place-id",
        "displayName": {"text": "Invalid Coordinate Place"},
        "location": {"latitude": 132.0776, "longitude": 34.7868},
        "types": ["museum"],
    }

    assert google_place_to_external(raw) is None


def test_google_place_to_external_drops_invalid_numeric_facts() -> None:
    raw = {
        "id": "place-id",
        "displayName": {"text": "Museum"},
        "location": {"latitude": 32.0776, "longitude": 34.7868},
        "types": ["museum"],
        "rating": 7.0,
        "userRatingCount": -1,
        "photos": [
            {"name": "places/place-ref/photos/photo-ref", "widthPx": True, "heightPx": 0}
        ],
    }

    result = google_place_to_external(raw)

    assert result is not None
    assert result.rating is None
    assert result.review_count is None
    assert result.photos[0].width_px is None
    assert result.photos[0].height_px is None


def test_google_place_to_external_bounds_categories_and_photos() -> None:
    raw = {
        "id": "place-id",
        "displayName": {"text": "Museum"},
        "location": {"latitude": 32.0776, "longitude": 34.7868},
        "primaryType": " Tourist Attraction! ",
        "types": [
            "point_of_interest",
            "Museum",
            "museum",
            "x" * 81,
            *[f"type_{index}" for index in range(80)],
        ],
        "photos": [
            {
                "name": f"places/place-ref/photos/{index}",
                "widthPx": 1200,
                "heightPx": 800,
                "authorAttributions": [
                    {"displayName": "A" * 600, "uri": "javascript:alert(1)"}
                ],
            }
            for index in range(30)
        ],
    }

    result = google_place_to_external(raw)

    assert result is not None
    assert result.categories[0] == "tourist_attraction"
    assert "point_of_interest" not in result.categories
    assert len(result.categories) == 50
    assert len(result.photos) == 20
    assert result.photos[0].attribution is None
    assert result.photos[0].attribution_uri is None


def test_google_place_to_external_skips_invalid_photo_names() -> None:
    raw = {
        "id": "place-id",
        "displayName": {"text": "Museum"},
        "location": {"latitude": 32.0776, "longitude": 34.7868},
        "types": ["museum"],
        "photos": [
            {"name": "places/photo-ref/photos/valid", "widthPx": 1200, "heightPx": 800},
            {"name": "places/photo-ref/photos/../bad", "widthPx": 1200, "heightPx": 800},
        ],
    }

    result = google_place_to_external(raw)

    assert result is not None
    assert [photo.name for photo in result.photos] == ["places/photo-ref/photos/valid"]


def test_google_place_to_external_keeps_only_public_http_website_urls() -> None:
    raw = {
        "id": "place-id",
        "displayName": {"text": "Museum"},
        "location": {"latitude": 32.0776, "longitude": 34.7868},
        "types": ["museum"],
        "websiteUri": "not-a-url",
    }

    invalid = google_place_to_external(raw)
    valid = google_place_to_external({**raw, "websiteUri": "https://example.com"})
    credentialed = google_place_to_external(
        {**raw, "websiteUri": "https://user:password@example.com"}
    )
    private_host = google_place_to_external({**raw, "websiteUri": "http://192.168.1.10"})
    localhost = google_place_to_external({**raw, "websiteUri": "http://localhost"})
    malformed_host = google_place_to_external({**raw, "websiteUri": "https://bad_host"})

    assert invalid is not None
    assert invalid.website_uri is None
    assert valid is not None
    assert valid.website_uri == "https://example.com"
    assert credentialed is not None
    assert credentialed.website_uri is None
    assert private_host is not None
    assert private_host.website_uri is None
    assert localhost is not None
    assert localhost.website_uri is None
    assert malformed_host is not None
    assert malformed_host.website_uri is None


def test_external_place_result_rejects_invalid_provider_identity_and_urls() -> None:
    payload = {
        "provider": "google_places",
        "provider_place_id": " places/example ",
        "name": " Museum ",
        "latitude": 32.0776,
        "longitude": 34.7868,
        "categories": ["museum"],
        "price_level": " PRICE_LEVEL_MODERATE ",
        "address": "  1 Museum Way  ",
        "country_code": " il ",
        "city": "  Tel Aviv-Yafo  ",
        "business_status": " OPERATIONAL ",
        "website_uri": " https://example.com ",
        "raw_provider_payload": {"id": "places/example"},
    }

    normalized = ExternalPlaceResult.model_validate(payload)

    assert normalized.provider_place_id == "places/example"
    assert normalized.name == "Museum"
    assert normalized.price_level == "PRICE_LEVEL_MODERATE"
    assert normalized.address == "1 Museum Way"
    assert normalized.country_code == "IL"
    assert normalized.city == "Tel Aviv-Yafo"
    assert normalized.business_status == "OPERATIONAL"
    assert normalized.website_uri == "https://example.com"

    with pytest.raises(ValidationError):
        ExternalPlaceResult.model_validate({**payload, "provider": "fake_provider"})
    with pytest.raises(ValidationError):
        ExternalPlaceResult.model_validate({**payload, "trusted": True})
    with pytest.raises(ValidationError):
        ExternalPlaceResult.model_validate({**payload, "provider_place_id": "   "})
    with pytest.raises(ValidationError):
        ExternalPlaceResult.model_validate({**payload, "country_code": "israel"})
    with pytest.raises(ValidationError):
        ExternalPlaceResult.model_validate(
            {**payload, "website_uri": "javascript:alert(1)"}
        )
    with pytest.raises(ValidationError):
        ExternalPlaceResult.model_validate(
            {**payload, "website_uri": "https://user:password@example.com"}
        )
    with pytest.raises(ValidationError):
        ExternalPlaceResult.model_validate(
            {**payload, "website_uri": "http://localhost:8000"}
        )
    with pytest.raises(ValidationError):
        ExternalPlaceResult.model_validate(
            {**payload, "website_uri": "https://192.168.1.10"}
        )
    with pytest.raises(ValidationError):
        ExternalPlaceResult.model_validate(
            {**payload, "opening_hours": {"weekdayDescriptions": ["x" * 8_100]}}
        )
    with pytest.raises(ValidationError):
        ExternalPlaceResult.model_validate(
            {**payload, "raw_provider_payload": {"blob": "x" * 33_000}}
        )


def test_external_place_photo_normalizes_attribution_uri() -> None:
    photo = ExternalPlacePhoto(
        name="places/place-ref/photos/photo-ref",
        attribution_uri=" https://example.com/author ",
    )

    assert photo.attribution_uri == "https://example.com/author"

    with pytest.raises(ValidationError):
        ExternalPlacePhoto(
            name="places/place-ref/photos/photo-ref",
            attribution_uri="javascript:alert(1)",
        )
    with pytest.raises(ValidationError):
        ExternalPlacePhoto(
            name="places/place-ref/photos/photo-ref",
            attribution_uri="http://localhost:8000/author",
        )


def test_provider_place_schemas_reject_non_finite_numeric_values() -> None:
    base = {
        "provider": "google_places",
        "provider_place_id": "places/example",
        "name": "Museum",
        "latitude": 32.0776,
        "longitude": 34.7868,
        "categories": ["museum"],
        "raw_provider_payload": {"id": "places/example"},
    }

    with pytest.raises(ValidationError):
        SearchNearbyPlacesInput(
            latitude=float("inf"),
            longitude=34.7868,
            radius_meters=2500,
        )
    with pytest.raises(ValidationError):
        ExternalPlaceResult.model_validate({**base, "longitude": float("nan")})
    with pytest.raises(ValidationError):
        ExternalPlaceResult.model_validate({**base, "rating": float("nan")})


def test_google_place_to_external_keeps_only_safe_phone_numbers() -> None:
    raw = {
        "id": "place-id",
        "displayName": {"text": "Museum"},
        "location": {"latitude": 32.0776, "longitude": 34.7868},
        "types": ["museum"],
        "nationalPhoneNumber": "javascript:alert(1)",
        "internationalPhoneNumber": "+972 3-555-1234",
    }

    fallback = google_place_to_external(raw)
    invalid = google_place_to_external({**raw, "internationalPhoneNumber": "+++"})

    assert fallback is not None
    assert fallback.phone_number == "+972 3-555-1234"
    assert invalid is not None
    assert invalid.phone_number is None


def json_payload_length(value: object) -> int:
    return len(json.dumps(value, separators=(",", ":"), sort_keys=True))
