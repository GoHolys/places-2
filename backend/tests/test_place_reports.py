from hashlib import sha256
from uuid import UUID

from app.modules.places.places_router import place_report_rate_limit_key
from app.modules.places.places_repository import report_review_threshold_reached

PLACE_ID = UUID("6f356772-d559-4e67-ad97-b9444b66293f")


def test_report_review_threshold_requires_second_open_report() -> None:
    assert not report_review_threshold_reached(existing_open_count=0)
    assert report_review_threshold_reached(existing_open_count=1)


def test_place_report_rate_limit_key_hashes_actor_and_place_identity() -> None:
    actor = "8b09097e-857d-4f41-9a0c-53da4ba7fb2c"
    key = place_report_rate_limit_key(actor=actor, place_id=PLACE_ID)

    expected_actor_hash = sha256(actor.encode("utf-8")).hexdigest()[:16]
    expected_place_hash = sha256(str(PLACE_ID).encode("utf-8")).hexdigest()[:16]
    assert key == f"report:{expected_actor_hash}:{expected_place_hash}"
    assert actor not in key
    assert str(PLACE_ID) not in key
