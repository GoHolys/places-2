from datetime import UTC, datetime

from app.jobs.cleanup_events import cleanup_old_events_sql
from app.models import User
from app.modules.analytics.analytics_schemas import rounded_event_coordinate
from app.modules.users.users_repository import (
    deleted_user_event_anonymization_values,
    deleted_user_values,
)


def test_event_coordinates_are_rounded_for_privacy() -> None:
    assert rounded_event_coordinate(32.0853123) == 32.085
    assert rounded_event_coordinate(None) is None


def test_deleted_user_event_anonymization_removes_place_link_location_and_metadata() -> None:
    assert deleted_user_event_anonymization_values() == {
        "user_id": None,
        "anonymous_session_id": None,
        "place_id": None,
        "latitude": None,
        "longitude": None,
        "metadata_json": {},
    }


def test_deleted_user_values_remove_identity_and_admin_role() -> None:
    deleted_at = datetime.now(UTC)

    assert deleted_user_values(deleted_at) == {
        "email": None,
        "password_hash": None,
        "display_name": None,
        "avatar_url": None,
        "auth_provider": "deleted",
        "role": "user",
        "deleted_at": deleted_at,
        "updated_at": deleted_at,
    }


def test_deleted_user_auth_state_requires_non_admin_role() -> None:
    constraints = {
        constraint.name: str(constraint.sqltext)
        for constraint in User.__table__.constraints
        if constraint.name
    }

    assert "role = 'user'" in constraints["users_auth_state_ck"]


def test_analytics_retention_cleanup_applies_to_authenticated_events() -> None:
    sql = cleanup_old_events_sql().casefold()

    assert "from user_place_events" in sql
    assert "created_at <" in sql
    assert "user_id is null" not in sql
