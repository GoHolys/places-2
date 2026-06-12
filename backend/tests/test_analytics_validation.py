from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.modules.analytics import analytics_router
from app.modules.analytics.analytics_repository import accepts_public_place_events
from app.modules.analytics.analytics_schemas import PlaceEventRequest


def test_place_event_request_rejects_non_finite_coordinates() -> None:
    with pytest.raises(ValidationError):
        PlaceEventRequest(event_type="manual_location_search", latitude=float("nan"))

    with pytest.raises(ValidationError):
        PlaceEventRequest(event_type="manual_location_search", longitude=float("inf"))


def test_place_event_request_rounds_coordinates_for_privacy() -> None:
    request = PlaceEventRequest(
        event_type="impression",
        place_id=uuid4(),
        latitude=32.0853123,
        longitude=34.7818123,
    )

    assert request.latitude == 32.085
    assert request.longitude == 34.782


def test_place_event_request_rejects_unknown_fields() -> None:
    with pytest.raises(ValidationError):
        PlaceEventRequest(event_type="impression", unexpected=True)


def test_place_event_request_rejects_place_id_on_global_events() -> None:
    with pytest.raises(ValidationError):
        PlaceEventRequest(
            event_type="preference_onboarding_completed",
            place_id=uuid4(),
        )

    request = PlaceEventRequest(event_type="open_details", place_id=uuid4())

    assert request.place_id is not None


def test_place_event_request_rejects_coordinates_on_global_events() -> None:
    with pytest.raises(ValidationError):
        PlaceEventRequest(
            event_type="discovery_success",
            latitude=32.0853123,
            longitude=34.7818123,
        )


def test_place_event_request_rejects_partial_coordinate_pairs() -> None:
    with pytest.raises(ValidationError):
        PlaceEventRequest(
            event_type="impression",
            place_id=uuid4(),
            latitude=32.0853123,
        )

    with pytest.raises(ValidationError):
        PlaceEventRequest(
            event_type="impression",
            place_id=uuid4(),
            longitude=34.7818123,
        )


def test_place_event_request_rejects_unbounded_rating_metadata() -> None:
    place_id = uuid4()

    assert (
        PlaceEventRequest(
            event_type="rating_submitted",
            place_id=place_id,
            metadata={"rating": 4.5},
        ).metadata["rating"]
        == 4.5
    )

    for metadata in (
        {},
        {"rating": 0},
        {"rating": 6},
        {"rating": True},
        {"rating": "5"},
    ):
        with pytest.raises(ValidationError):
            PlaceEventRequest(
                event_type="rating_submitted",
                place_id=place_id,
                metadata=metadata,
            )


def test_place_event_request_rejects_unbounded_time_spent_metadata() -> None:
    place_id = uuid4()

    assert (
        PlaceEventRequest(
            event_type="place_detail_time_spent",
            place_id=place_id,
            metadata={"duration_seconds": 180},
        ).metadata["duration_seconds"]
        == 180
    )

    for metadata in (
        {},
        {"duration_seconds": 0},
        {"duration_seconds": 181},
        {"duration_seconds": False},
        {"duration_seconds": "60"},
    ):
        with pytest.raises(ValidationError):
            PlaceEventRequest(
                event_type="place_detail_time_spent",
                place_id=place_id,
                metadata=metadata,
            )


def test_public_place_events_require_approved_non_closed_places() -> None:
    assert accepts_public_place_events("approved", "OPERATIONAL")
    assert accepts_public_place_events("approved", None)
    assert not accepts_public_place_events("needs_review", "OPERATIONAL")
    assert not accepts_public_place_events("approved", "CLOSED_PERMANENTLY")


def test_analytics_rate_limit_key_hashes_actor_and_place_identity() -> None:
    key = analytics_router.analytics_rate_limit_key(
        actor="session:session-123",
        event_type="impression",
        place="place-123",
    )

    assert key.startswith("event:impression:")
    assert "session-123" not in key
    assert "place-123" not in key


def test_analytics_actor_rate_limit_key_hashes_actor_identity() -> None:
    key = analytics_router.analytics_actor_rate_limit_key(actor="session:session-123")

    assert key.startswith("event_actor:")
    assert "session-123" not in key


def test_analytics_place_event_limit_is_stricter_for_interactions() -> None:
    assert analytics_router.analytics_place_event_limit("impression") == 60
    assert analytics_router.analytics_place_event_limit("save") == 20
