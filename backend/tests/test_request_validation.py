from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.core.errors import ApiError
from app.modules.analytics.analytics_repository import (
    accepts_public_place_events,
    anonymous_session_id_for_event,
    should_dedupe_place_event,
)
from app.modules.analytics.analytics_schemas import PlaceEventRequest
from app.modules.discovery.discovery_schemas import DiscoveryNearbyRequest
from app.modules.places.places_router import normalize_language_code_for_refresh
from app.modules.places.places_schemas import ReportPlaceRequest
from app.modules.preferences.preferences_schemas import PreferencesResponse, PreferencesUpdate
from app.modules.saved.saved_router import normalize_collection_query
from app.modules.saved.saved_schemas import SavePlaceRequest


def test_save_place_request_normalizes_collection_name() -> None:
    request = SavePlaceRequest(place_id=uuid4(), collection_name="  favorites  ")

    assert request.collection_name == "favorites"


def test_save_place_request_rejects_blank_collection_name() -> None:
    with pytest.raises(ValidationError):
        SavePlaceRequest(place_id=uuid4(), collection_name="   ")


def test_save_place_request_rejects_unknown_fields() -> None:
    with pytest.raises(ValidationError):
        SavePlaceRequest(place_id=uuid4(), collection_name="favorites", owner_role="admin")


def test_unsave_collection_query_normalizes_collection_name() -> None:
    assert normalize_collection_query(None) is None
    assert normalize_collection_query("  favorites  ") == "favorites"


def test_unsave_collection_query_rejects_blank_collection_name() -> None:
    with pytest.raises(ApiError) as exc_info:
        normalize_collection_query("   ")

    assert exc_info.value.message == "Collection name is invalid."


def test_report_place_request_normalizes_blank_description_to_none() -> None:
    request = ReportPlaceRequest(reason="wrong_details", description="   ")

    assert request.description is None


def test_report_place_request_trims_description() -> None:
    request = ReportPlaceRequest(reason="wrong_details", description="  stale details  ")

    assert request.description == "stale details"


def test_report_place_request_rejects_overlong_description() -> None:
    with pytest.raises(ValidationError):
        ReportPlaceRequest(reason="wrong_details", description="x" * 1001)


def test_report_place_request_rejects_unknown_fields() -> None:
    with pytest.raises(ValidationError):
        ReportPlaceRequest(reason="wrong_details", description=None, status="resolved")


def test_place_event_request_normalizes_session_id_and_metadata_keys() -> None:
    request = PlaceEventRequest(
        event_type="filter_selected",
        anonymous_session_id="  session-123  ",
        metadata={
            " source ": "database",
            "filters": {"categories": ["culture"], "walkable": True},
        },
    )

    assert request.anonymous_session_id == "session-123"
    assert request.metadata == {
        "source": "database",
        "filters": {"categories": ["culture"], "walkable": True},
    }


def test_place_event_request_rejects_unsafe_session_id_characters() -> None:
    with pytest.raises(ValidationError):
        PlaceEventRequest(
            event_type="manual_location_search",
            anonymous_session_id="session:123",
        )


def test_place_event_request_rejects_overlong_session_id() -> None:
    with pytest.raises(ValidationError):
        PlaceEventRequest(
            event_type="manual_location_search",
            anonymous_session_id="a" * 121,
        )


def test_place_event_request_rejects_unbounded_metadata() -> None:
    metadata = {f"key_{index}": index for index in range(21)}

    with pytest.raises(ValidationError):
        PlaceEventRequest(event_type="manual_location_search", metadata=metadata)


def test_place_event_request_rejects_deep_metadata() -> None:
    with pytest.raises(ValidationError):
        PlaceEventRequest(
            event_type="manual_location_search",
            metadata={"a": {"b": {"c": {"d": {"e": 1}}}}},
        )


def test_place_event_request_rejects_oversized_metadata_json() -> None:
    with pytest.raises(ValidationError):
        PlaceEventRequest(
            event_type="manual_location_search",
            metadata={f"key_{index}": ["x" * 500 for _ in range(25)] for index in range(20)},
        )


def test_place_event_request_rejects_out_of_range_coordinates() -> None:
    with pytest.raises(ValidationError):
        PlaceEventRequest(event_type="impression", place_id=uuid4(), latitude=91)
    with pytest.raises(ValidationError):
        PlaceEventRequest(event_type="impression", place_id=uuid4(), longitude=181)


def test_discovery_request_normalizes_blank_session_id_to_none() -> None:
    request = DiscoveryNearbyRequest(latitude=32.0853, longitude=34.7818, anonymous_session_id=" ")

    assert request.anonymous_session_id is None


def test_discovery_request_normalizes_language_code_region_separator() -> None:
    request = DiscoveryNearbyRequest(
        latitude=32.0853,
        longitude=34.7818,
        language_code=" PT_BR ",
    )

    assert request.language_code == "pt-br"


def test_discovery_request_canonicalizes_category_filters() -> None:
    request = DiscoveryNearbyRequest(
        latitude=32.0853,
        longitude=34.7818,
        filters={"categories": [" Food ", "culture", "food", "Photo Spots!"]},
    )

    assert request.filters.categories == ["culture", "food", "photo_spots"]


def test_discovery_request_rejects_invalid_language_code() -> None:
    with pytest.raises(ValidationError):
        DiscoveryNearbyRequest(
            latitude=32.0853,
            longitude=34.7818,
            language_code="en<script>",
        )


def test_discovery_request_rejects_unsafe_session_id_characters() -> None:
    with pytest.raises(ValidationError):
        DiscoveryNearbyRequest(
            latitude=32.0853,
            longitude=34.7818,
            anonymous_session_id="bad/session",
        )


def test_place_event_request_accepts_product_analytics_events() -> None:
    events = [
        ("place_detail_time_spent", {"duration_seconds": 12}),
        ("preference_onboarding_completed", {"interests_count": 3}),
        ("preference_onboarding_dismissed", {"interests_count": 0}),
    ]

    for event_type, metadata in events:
        place_id = uuid4() if event_type == "place_detail_time_spent" else None
        request = PlaceEventRequest(event_type=event_type, place_id=place_id, metadata=metadata)

        assert request.event_type == event_type


def test_authenticated_analytics_events_drop_anonymous_session_link() -> None:
    assert (
        anonymous_session_id_for_event(
            user_id=uuid4(),
            anonymous_session_id="anonymous-session",
        )
        is None
    )
    assert (
        anonymous_session_id_for_event(
            user_id=None,
            anonymous_session_id="anonymous-session",
        )
        == "anonymous-session"
    )


def test_public_place_events_require_approved_moderation_status() -> None:
    assert accepts_public_place_events("approved")
    assert not accepts_public_place_events(None)
    assert not accepts_public_place_events("pending")
    assert not accepts_public_place_events("needs_review")
    assert not accepts_public_place_events("hidden")


def test_duplicate_suppression_targets_ranking_influencing_place_events() -> None:
    for event_type in [
        "save",
        "directions_tap",
        "open_details",
        "share",
        "rating_submitted",
        "skip",
        "place_detail_time_spent",
    ]:
        assert should_dedupe_place_event(event_type)
    for event_type in ["impression", "unsave", "report", "filter_selected"]:
        assert not should_dedupe_place_event(event_type)


def test_preferences_update_normalizes_free_form_values() -> None:
    request = PreferencesUpdate(
        interests=["culture", "food", "culture"],
        language_code=" EN ",
        avoided_categories=[" stairs ", "Stairs", ""],
        food_restrictions=[" kosher ", "Kosher", ""],
        accessibility_needs={" notes ": "  Step-free routes.  ", "empty": "  "},
    )

    assert request.interests == ["culture", "food"]
    assert request.language_code == "en"
    assert request.avoided_categories == ["stairs"]
    assert request.food_restrictions == ["kosher"]
    assert request.accessibility_needs == {"notes": "Step-free routes."}


def test_preferences_update_rejects_invalid_language_code() -> None:
    with pytest.raises(ValidationError):
        PreferencesUpdate(language_code="english")


def test_preferences_update_rejects_unknown_fields() -> None:
    with pytest.raises(ValidationError):
        PreferencesUpdate(language_code="en", admin_notes="trusted")


def test_refresh_language_code_query_uses_shared_validation() -> None:
    assert normalize_language_code_for_refresh(" ZH_HANT ") == "zh-hant"
    with pytest.raises(ApiError) as exc_info:
        normalize_language_code_for_refresh("bad/language")

    assert exc_info.value.status_code == 422
    assert exc_info.value.code == "invalid_language_code"
    assert exc_info.value.message == "Language code is invalid."
    assert "bad/language" not in exc_info.value.message


def test_preferences_update_rejects_unbounded_accessibility_metadata() -> None:
    with pytest.raises(ValidationError):
        PreferencesUpdate(accessibility_needs={f"key_{index}": "value" for index in range(21)})


def test_preferences_update_rejects_unbounded_preference_arrays() -> None:
    with pytest.raises(ValidationError):
        PreferencesUpdate(avoided_categories=[f"category_{index}" for index in range(51)])
    with pytest.raises(ValidationError):
        PreferencesUpdate(food_restrictions=[f"restriction_{index}" for index in range(31)])


def test_preferences_response_normalizes_persisted_free_form_values() -> None:
    response = PreferencesResponse(
        interests=["culture", "food", "culture"],
        avoided_categories=[" stairs ", "Stairs", ""],
        food_restrictions=[" kosher ", "Kosher", ""],
        accessibility_needs={" notes ": "  Step-free routes.  ", "empty": "  "},
    )

    assert response.interests == ["culture", "food"]
    assert response.avoided_categories == ["stairs"]
    assert response.food_restrictions == ["kosher"]
    assert response.accessibility_needs == {"notes": "Step-free routes."}


def test_preferences_response_rejects_unbounded_persisted_values() -> None:
    with pytest.raises(ValidationError):
        PreferencesResponse(avoided_categories=[f"category_{index}" for index in range(51)])
    with pytest.raises(ValidationError):
        PreferencesResponse(food_restrictions=[f"restriction_{index}" for index in range(31)])
    with pytest.raises(ValidationError):
        PreferencesResponse(accessibility_needs={f"key_{index}": "value" for index in range(21)})
