from uuid import UUID

from app.jobs.refresh_places import refresh_place_log_value, refresh_place_uuid


def test_refresh_place_uuid_accepts_canonical_uuid() -> None:
    place_id = "6f356772-d559-4e67-ad97-b9444b66293f"

    assert refresh_place_uuid(place_id) == UUID(place_id)


def test_refresh_place_uuid_rejects_malformed_job_payloads() -> None:
    assert refresh_place_uuid("not-a-place-id") is None
    assert refresh_place_uuid("") is None
    assert refresh_place_uuid(["6f356772-d559-4e67-ad97-b9444b66293f"]) is None


def test_refresh_place_log_value_is_bounded_and_redacted() -> None:
    value = refresh_place_log_value(f"bad\nid token={'x' * 500}")

    assert "\n" not in value
    assert "x" * 80 not in value
    assert len(value) <= 240
    assert refresh_place_log_value(["bad"]) == "invalid"
