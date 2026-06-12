from dataclasses import replace
from datetime import UTC, datetime
from decimal import Decimal
from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.modules.places.places_repository import PlaceRecord, _float
from app.modules.places.places_service import (
    admin_detail_response,
    detail_response,
    public_place_is_available,
    summary_response,
)
from app.modules.places.places_schemas import PlacePhotoResponse, PlaceSummaryResponse


def test_public_detail_response_includes_traveler_enrichment_only() -> None:
    response = detail_response(place_record())
    payload = response.model_dump()

    assert response.best_for == ["culture", "photography"]
    assert response.family_friendly is True
    assert response.rainy_day_friendly is True
    assert response.accessibility_notes == "Step-free entrance."
    assert "hidden_gem_score" not in payload
    assert "moderation_status" not in payload
    assert "tourist_quality_score" not in payload


def test_summary_response_includes_primary_card_facts() -> None:
    response = summary_response(place_record())

    assert response.price_level == "PRICE_LEVEL_MODERATE"
    assert response.estimated_visit_minutes == 90
    assert response.practical_note == "Book tickets ahead."


def test_summary_response_normalizes_optional_text() -> None:
    record = replace(
        place_record(),
        name="  Tel Aviv Museum of Art  ",
        price_level="  PRICE_LEVEL_MODERATE  ",
        summary="  A major art museum.  ",
        practical_notes=["  "],
        photos=[
            {
                "name": "places/place-ref/photos/photo",
                "width_px": 1200,
                "height_px": 800,
                "attribution": "  Provider attribution  ",
                "attribution_uri": " https://example.com/author ",
            }
        ],
    )
    response = summary_response(record)

    assert response.name == "Tel Aviv Museum of Art"
    assert response.price_level == "PRICE_LEVEL_MODERATE"
    assert response.summary == "A major art museum."
    assert response.practical_note is None
    assert response.photo_attribution == "Provider attribution"
    assert response.photo_attribution_uri == "https://example.com/author"


def test_admin_detail_response_includes_internal_curation_fields() -> None:
    record = replace(place_record(), editorial_tags=[" culture ", "Culture", "photo_spots"])
    response = admin_detail_response(record)

    assert response.hidden_gem_score == 0.4
    assert response.photo_spot_score == 0.8
    assert response.moderation_status == "approved"
    assert response.editorial_tags == ["culture", "photo_spots"]
    assert response.tourist_quality_score == 0.9
    assert response.safety_score == 0.95


def test_public_place_availability_requires_approved_moderation() -> None:
    assert public_place_is_available(place_record())
    assert not public_place_is_available(None)
    assert not public_place_is_available(replace(place_record(), moderation_status="pending"))
    assert not public_place_is_available(replace(place_record(), moderation_status="needs_review"))
    assert not public_place_is_available(replace(place_record(), moderation_status="hidden"))
    assert not public_place_is_available(
        replace(place_record(), business_status="CLOSED_PERMANENTLY")
    )


def test_detail_response_omits_invalid_persisted_website_uri() -> None:
    record = replace(place_record(), website_uri="not-a-url")
    credentialed = replace(place_record(), website_uri="https://user:password@example.com")
    localhost = replace(place_record(), website_uri="http://localhost:8000")
    private_host = replace(place_record(), website_uri="https://192.168.1.10")

    assert detail_response(record).website_uri is None
    assert detail_response(credentialed).website_uri is None
    assert detail_response(localhost).website_uri is None
    assert detail_response(private_host).website_uri is None


def test_detail_response_includes_safe_photo_attribution_uri() -> None:
    record = replace(
        place_record(),
        photos=[
            {
                "name": "places/place-ref/photos/photo",
                "url": "https://example.com/photo.jpg",
                "attribution": "Provider attribution",
                "attribution_uri": "https://example.com/author",
            },
            {
                "name": "places/place-ref/photos/unsafe",
                "attribution": "Unsafe provider attribution",
                "attribution_uri": "javascript:alert(1)",
            },
            {
                "name": "places/place-ref/photos/private",
                "attribution": "Private provider attribution",
                "attribution_uri": "http://localhost:8000/author",
            },
        ],
    )

    response = detail_response(record)

    assert response.photos[0].attribution_uri == "https://example.com/author"
    assert response.photos[1].attribution_uri is None
    assert response.photos[2].attribution_uri is None


def test_place_response_schemas_reject_credentialed_urls() -> None:
    with pytest.raises(ValidationError):
        PlacePhotoResponse(
            name="places/place-ref/photos/photo",
            url="https://user:password@example.com/photo.jpg",
        )

    with pytest.raises(ValidationError):
        PlaceSummaryResponse(
            **{
                **place_summary_payload(),
                "photo_url": "https://user:password@example.com/photo.jpg",
            },
        )


def test_photo_proxy_response_urls_allow_local_api_hosts() -> None:
    photo = PlacePhotoResponse(
        name="places/place-ref/photos/photo",
        url="http://localhost:8000/places/8b09097e-857d-4f41-9a0c-53da4ba7fb2c/photos/places%2Fplace-ref%2Fphotos%2Fphoto",
    )
    summary = PlaceSummaryResponse(
        **{
            **place_summary_payload(),
            "photo_url": "http://localhost:8000/places/8b09097e-857d-4f41-9a0c-53da4ba7fb2c/photos/places%2Fplace-ref%2Fphotos%2Fphoto",
        },
    )

    assert photo.url.startswith("http://localhost:8000/")
    assert summary.photo_url is not None
    assert summary.photo_url.startswith("http://localhost:8000/")


def test_place_response_schemas_reject_private_external_urls() -> None:
    with pytest.raises(ValidationError):
        PlacePhotoResponse(
            name="places/place-ref/photos/photo",
            url="https://example.com/photo.jpg",
            attribution_uri="http://localhost:8000/author",
        )

    with pytest.raises(ValidationError):
        PlaceSummaryResponse(
            **{
                **place_summary_payload(),
                "photo_attribution_uri": "https://192.168.1.10/author",
            },
        )


def test_detail_response_omits_invalid_persisted_phone_number() -> None:
    record = replace(place_record(), phone_number="javascript:alert(1)")

    assert detail_response(record).phone_number is None


def test_detail_response_sanitizes_persisted_opening_hours() -> None:
    record = replace(
        place_record(),
        opening_hours={
            "openNow": True,
            "weekdayDescriptions": [" Monday: 10:00 AM - 6:00 PM ", "x" * 200],
            "periods": [{"blob": "x" * 20_000}],
        },
    )

    assert detail_response(record).opening_hours == {
        "openNow": True,
        "weekdayDescriptions": ["Monday: 10:00 AM - 6:00 PM"],
    }


def test_detail_response_rejects_invalid_provider_rating() -> None:
    record = replace(place_record(), rating=6.2)

    with pytest.raises(ValidationError):
        detail_response(record)


def test_detail_response_rejects_non_finite_place_numbers() -> None:
    with pytest.raises(ValidationError):
        detail_response(replace(place_record(), latitude=float("nan")))
    with pytest.raises(ValidationError):
        summary_response(replace(place_record(), longitude=float("inf")))
    with pytest.raises(ValidationError):
        detail_response(replace(place_record(), rating=float("nan")))


def test_place_repository_float_conversion_drops_non_finite_numbers() -> None:
    assert _float(Decimal("NaN")) is None
    assert _float(float("inf")) is None
    assert _float(Decimal("4.5")) == 4.5


def test_response_schemas_bound_provider_categories_and_photos() -> None:
    record = replace(
        place_record(),
        category_labels=["Museum", "museum", *[f"type_{index}" for index in range(80)]],
        photos=[
            {
                "name": f"places/place-ref/photos/{index}",
                "width_px": 1200,
                "height_px": 800,
                "attribution": "A" * 500,
            }
            for index in range(30)
        ],
    )

    response = detail_response(record)

    assert response.category_labels[0] == "museum"
    assert len(response.category_labels) == 50
    assert len(response.photos) == 20


def test_detail_response_normalizes_enrichment_lists() -> None:
    record = replace(
        place_record(),
        best_for=[" culture ", "Culture", ""],
        practical_notes=[" Book ahead. ", ""],
    )

    response = detail_response(record)

    assert response.best_for == ["culture"]
    assert response.practical_notes == ["Book ahead."]


def test_detail_response_normalizes_optional_enrichment_text() -> None:
    record = replace(
        place_record(),
        name="  Tel Aviv Museum of Art  ",
        address="  1 Museum Way  ",
        summary="  A major art museum.  ",
        tourist_appeal="  Strong permanent collection.  ",
        price_level="  PRICE_LEVEL_MODERATE  ",
        best_time_to_visit="  Morning  ",
        accessibility_notes="  Step-free entrance.  ",
    )

    response = detail_response(record)

    assert response.name == "Tel Aviv Museum of Art"
    assert response.address == "1 Museum Way"
    assert response.summary == "A major art museum."
    assert response.tourist_appeal == "Strong permanent collection."
    assert response.price_level == "PRICE_LEVEL_MODERATE"
    assert response.best_time_to_visit == "Morning"
    assert response.accessibility_notes == "Step-free entrance."


def test_detail_response_rejects_oversized_enrichment_lists() -> None:
    with pytest.raises(ValidationError):
        detail_response(replace(place_record(), best_for=["x" * 81]))
    with pytest.raises(ValidationError):
        detail_response(replace(place_record(), practical_notes=["x" * 241]))
    with pytest.raises(ValidationError):
        detail_response(
            replace(place_record(), best_for=[f"tag_{index}" for index in range(13)])
        )


def test_detail_response_rejects_oversized_optional_enrichment_text() -> None:
    with pytest.raises(ValidationError):
        detail_response(replace(place_record(), name="x" * 301))
    with pytest.raises(ValidationError):
        detail_response(replace(place_record(), address="x" * 1001))
    with pytest.raises(ValidationError):
        detail_response(replace(place_record(), price_level="x" * 81))
    with pytest.raises(ValidationError):
        detail_response(replace(place_record(), summary="x" * 421))
    with pytest.raises(ValidationError):
        detail_response(replace(place_record(), tourist_appeal="x" * 701))
    with pytest.raises(ValidationError):
        detail_response(replace(place_record(), best_time_to_visit="x" * 161))
    with pytest.raises(ValidationError):
        detail_response(replace(place_record(), accessibility_notes="x" * 1001))


def test_admin_detail_response_rejects_invalid_internal_score() -> None:
    record = replace(place_record(), hidden_gem_score=1.4)

    with pytest.raises(ValidationError):
        admin_detail_response(record)


def test_admin_detail_response_rejects_oversized_editorial_tags() -> None:
    with pytest.raises(ValidationError):
        admin_detail_response(replace(place_record(), editorial_tags=["x" * 81]))
    with pytest.raises(ValidationError):
        admin_detail_response(
            replace(
                place_record(),
                editorial_tags=[f"tag_{index}" for index in range(41)],
            )
        )


def place_record() -> PlaceRecord:
    return PlaceRecord(
        place_id=uuid4(),
        provider_primary="google_places",
        provider_place_id="places/example",
        name="Tel Aviv Museum of Art",
        category_labels=["museum"],
        latitude=32.0776,
        longitude=34.7868,
        distance_meters=None,
        rating=4.6,
        review_count=8500,
        price_level="PRICE_LEVEL_MODERATE",
        address=None,
        opening_hours=None,
        photos=[],
        business_status="OPERATIONAL",
        moderation_status="approved",
        data_freshness_at=datetime.now(UTC),
        summary="A major art museum.",
        tourist_appeal="Strong permanent collection.",
        best_for=["culture", "photography"],
        best_time_to_visit="Morning",
        estimated_visit_minutes=90,
        practical_notes=["Book tickets ahead."],
        hidden_gem_score=0.4,
        photo_spot_score=0.8,
        family_friendly=True,
        rainy_day_friendly=True,
        accessibility_notes="Step-free entrance.",
        website_uri=None,
        phone_number=None,
        tourist_quality_score=0.9,
        safety_score=0.95,
        editorial_tags=["culture"],
        trending_score_7d=12.0,
    )


def place_summary_payload() -> dict[str, object]:
    return {
        "place_id": uuid4(),
        "name": "Tel Aviv Museum of Art",
        "category_labels": ["museum"],
        "latitude": 32.0776,
        "longitude": 34.7868,
        "distance_meters": 420,
        "rating": 4.6,
        "review_count": 8542,
        "price_level": None,
        "is_open_now": True,
        "summary": "A major art museum.",
        "estimated_visit_minutes": 90,
        "practical_note": "Book tickets ahead.",
        "reason": None,
        "score": None,
        "photo_url": None,
        "photo_attribution": None,
        "photo_attribution_uri": None,
    }
