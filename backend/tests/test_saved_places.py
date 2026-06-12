from uuid import UUID

import pytest
from pydantic import ValidationError

from app.core.errors import ApiError
from app.modules.saved.saved_repository import saved_items_query, saved_place_records_query
from app.modules.saved.saved_router import normalize_collection_query
from app.modules.saved.saved_schemas import (
    MAX_SAVED_PLACES_RESPONSE_ITEMS,
    SavePlaceRequest,
    SavedPlacesResponse,
    normalize_collection_name,
)


def test_saved_collection_names_are_canonicalized() -> None:
    assert normalize_collection_name(" Want   To Visit ") == "want_to_visit"
    assert normalize_collection_name("Trip__Day  One") == "trip_day_one"
    assert normalize_collection_name("R&D / Cafe Day") == "r_d_cafe_day"


def test_save_place_request_normalizes_collection_name() -> None:
    request = SavePlaceRequest(
        place_id="8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
        collection_name=" Favorites ",
    )

    assert request.collection_name == "favorites"


def test_save_place_request_rejects_blank_collection_name() -> None:
    with pytest.raises(ValidationError):
        SavePlaceRequest(
            place_id="8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
            collection_name=" ",
        )


def test_save_place_request_rejects_names_without_identifier_characters() -> None:
    with pytest.raises(ValidationError):
        SavePlaceRequest(
            place_id="8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
            collection_name="!!!",
        )


def test_collection_name_normalizer_enforces_canonical_length() -> None:
    with pytest.raises(ValueError):
        normalize_collection_name("a" * 81)


def test_unsave_collection_query_uses_same_normalization() -> None:
    assert normalize_collection_query(" Today List ") == "today_list"
    assert normalize_collection_query(None) is None


def test_unsave_collection_query_rejects_invalid_collection_name() -> None:
    with pytest.raises(ApiError) as exc_info:
        normalize_collection_query("!!!")

    assert exc_info.value.status_code == 422
    assert exc_info.value.code == "invalid_collection_name"
    assert exc_info.value.message == "Collection name is invalid."
    assert "!!!" not in exc_info.value.message


def test_saved_places_response_bounds_result_count() -> None:
    item = {
        "place_id": "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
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
        "collection_name": "want_to_visit",
    }

    SavedPlacesResponse(results=[item] * MAX_SAVED_PLACES_RESPONSE_ITEMS)
    with pytest.raises(ValidationError):
        SavedPlacesResponse(results=[item] * (MAX_SAVED_PLACES_RESPONSE_ITEMS + 1))


def test_saved_places_response_rejects_non_canonical_collection_name() -> None:
    item = {
        "place_id": "8b09097e-857d-4f41-9a0c-53da4ba7fb2c",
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
        "collection_name": "Want To Visit",
    }

    with pytest.raises(ValidationError):
        SavedPlacesResponse(results=[item])


def test_saved_items_query_filters_public_places_before_limit() -> None:
    statement = saved_items_query(
        user_id=UUID("8b09097e-857d-4f41-9a0c-53da4ba7fb2c"),
        limit=50,
    )
    sql = str(statement.compile(compile_kwargs={"literal_binds": True})).casefold()

    assert "join places" in sql
    assert "places.moderation_status = 'approved'" in sql
    assert "places.business_status is distinct from 'closed_permanently'" in sql
    assert "limit 50" in sql


def test_saved_place_records_query_loads_public_place_records_without_n_plus_one() -> None:
    statement = saved_place_records_query(
        user_id=UUID("8b09097e-857d-4f41-9a0c-53da4ba7fb2c"),
        limit=50,
    )
    sql = str(statement).casefold()

    assert "from saved_places s" in sql
    assert "join places p on p.id = s.place_id" in sql
    assert "left join place_enrichments" in sql
    assert "left join place_trending_scores" in sql
    assert "left join (" in sql
    assert "place_reports" in sql
    assert "s.user_id = :user_id" in sql
    assert "p.moderation_status = 'approved'" in sql
    assert "p.business_status is distinct from 'closed_permanently'" in sql
    assert "order by s.created_at desc" in sql
    assert "limit :limit" in sql
