from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from pydantic import ValidationError
from redis.exceptions import RedisError

from app.core.errors import ApiError
from app.models import UserPreferences
from app.modules.discovery.discovery_schemas import DiscoveryNearbyRequest, DiscoveryNearbyResponse
from app.modules.discovery.discovery_service import (
    DISCOVERY_CACHE_VERSION,
    MAX_DISCOVERY_CACHE_CHARS,
    DiscoveryService,
    cache_get,
    cache_setex,
    decode_cached_value,
    discovery_cache_payload_too_large,
    encode_geohash,
    effective_radius_meters,
    expanded_database_categories,
    filter_records_by_budget,
    filter_records_by_tourist_attributes,
    implicit_preferences_cache_token,
    preferences_cache_token,
    records_have_stale_provider_data,
)
from app.modules.personalization.personalization_repository import CategoryAffinity
from app.modules.places.places_repository import PlaceRecord
from app.modules.places.places_providers import CATEGORY_TO_GOOGLE_TYPES, included_google_types
from app.modules.places.places_schemas import ExternalPlaceResult, SearchNearbyPlacesInput


def test_discovery_request_validates_radius_and_limit() -> None:
    request = DiscoveryNearbyRequest(
        latitude=32.0853,
        longitude=34.7818,
        radius_meters=2500,
        filters={"open_now": True, "categories": ["culture", "food"], "budget": "mid_range"},
        limit=30,
    )

    assert request.filters.open_now is True
    assert request.filters.categories == ["culture", "food"]


def test_discovery_response_bounds_result_count() -> None:
    DiscoveryNearbyResponse(
        source="database",
        stale=False,
        results=[place_summary_payload()] * 50,
    )
    with pytest.raises(ValidationError):
        DiscoveryNearbyResponse(
            source="database",
            stale=False,
            results=[place_summary_payload()] * 51,
        )


def test_discovery_request_normalizes_categories_and_language() -> None:
    request = DiscoveryNearbyRequest(
        latitude=32.0853,
        longitude=34.7818,
        filters={"categories": [" culture ", "Culture", "  ", "Photo   Spots"]},
        language_code=" EN ",
    )

    assert request.filters.categories == ["culture", "photo_spots"]
    assert request.language_code == "en"


def test_discovery_request_canonicalizes_inactive_boolean_filters() -> None:
    request = DiscoveryNearbyRequest(
        latitude=32.0853,
        longitude=34.7818,
        filters={"open_now": False, "walkable": False},
    )

    assert request.filters.open_now is None
    assert request.filters.walkable is None


def test_discovery_request_rounds_coordinates_to_stable_precision() -> None:
    request = DiscoveryNearbyRequest(
        latitude=32.08531234,
        longitude=34.78181234,
    )

    assert request.latitude == 32.08531
    assert request.longitude == 34.78181


def test_discovery_request_rejects_non_finite_numeric_values() -> None:
    with pytest.raises(ValidationError):
        DiscoveryNearbyRequest(latitude=float("nan"), longitude=34.7818)

    with pytest.raises(ValidationError):
        DiscoveryNearbyRequest(latitude=32.0853, longitude=float("inf"))

    with pytest.raises(ValidationError):
        DiscoveryNearbyRequest(
            latitude=32.0853,
            longitude=34.7818,
            filters={"min_rating": float("nan")},
        )


def test_discovery_request_rejects_unknown_fields() -> None:
    with pytest.raises(ValidationError):
        DiscoveryNearbyRequest(
            latitude=32.0853,
            longitude=34.7818,
            sort="distance",
        )

    with pytest.raises(ValidationError):
        DiscoveryNearbyRequest(
            latitude=32.0853,
            longitude=34.7818,
            filters={"open_now": True, "unexpected": True},
        )


def test_discovery_request_rejects_oversized_category_filter_arrays() -> None:
    with pytest.raises(ValidationError):
        DiscoveryNearbyRequest(
            latitude=32.0853,
            longitude=34.7818,
            filters={"categories": [f"category_{index}" for index in range(13)]},
        )


def test_geohash_is_stable_for_cache_keys() -> None:
    assert encode_geohash(32.0853, 34.7818) == "sv8wx2z"


def test_tourist_categories_expand_to_provider_categories() -> None:
    expanded = expanded_database_categories(["culture", "food"])

    assert "culture" in expanded
    assert "museum" in expanded
    assert "restaurant" in expanded


def test_v1_smart_category_filters_expand_to_safe_provider_types() -> None:
    expected = {
        "culture": {"museum", "art_gallery", "historical_landmark", "tourist_attraction"},
        "food": {"restaurant", "cafe", "bakery", "bar"},
        "nature": {"park", "tourist_attraction"},
        "nightlife": {"bar", "night_club"},
        "shopping": {"shopping_mall", "store"},
        "family": {"amusement_park", "zoo", "aquarium", "park"},
        "romantic": {"restaurant", "park", "tourist_attraction"},
        "photo_spots": {"tourist_attraction", "historical_landmark", "park"},
        "hidden_gems": {"tourist_attraction", "museum", "park", "cafe"},
        "rainy_day": {"museum", "art_gallery", "shopping_mall", "cafe"},
        "short_visit": {"tourist_attraction", "cafe", "park"},
    }

    assert expected.keys() <= CATEGORY_TO_GOOGLE_TYPES.keys()
    for category, provider_types in expected.items():
        assert provider_types <= set(included_google_types([category]))
    assert "garden" not in {item for values in CATEGORY_TO_GOOGLE_TYPES.values() for item in values}
    assert "market" not in {item for values in CATEGORY_TO_GOOGLE_TYPES.values() for item in values}


def test_unknown_categories_fall_back_to_default_provider_types() -> None:
    assert included_google_types(["unknown_future_category"]) == included_google_types([])


def test_provider_search_input_bounds_included_types() -> None:
    request = SearchNearbyPlacesInput(
        latitude=32.08531234,
        longitude=34.78181234,
        radius_meters=2500,
        included_types=[
            " Tourist Attraction! ",
            "tourist_attraction",
            "x" * 81,
            *[f"type_{index}" for index in range(50)],
        ],
    )

    assert request.included_types[0] == "tourist_attraction"
    assert len(request.included_types) == 20
    assert "x" * 81 not in request.included_types
    assert request.latitude == 32.08531
    assert request.longitude == 34.78181

    with pytest.raises(ValidationError):
        SearchNearbyPlacesInput(
            latitude=32.0853,
            longitude=34.7818,
            radius_meters=2500,
            provider_override="internal_curated",
        )


def test_walkable_filter_caps_effective_radius() -> None:
    request = DiscoveryNearbyRequest(
        latitude=32.0853,
        longitude=34.7818,
        radius_meters=5000,
        filters={"walkable": True},
    )

    assert effective_radius_meters(request) == 1500


def test_preference_cache_token_changes_when_ranking_preferences_change() -> None:
    base = user_preferences(interests=["food", "culture"], walking_preference="nearby_only")
    same_values = user_preferences(interests=["culture", "food"], walking_preference="nearby_only")
    changed = user_preferences(interests=["nightlife"], walking_preference="taxi_ok")

    assert preferences_cache_token(base) == preferences_cache_token(same_values)
    assert preferences_cache_token(base) != preferences_cache_token(changed)


def test_implicit_preference_cache_token_changes_with_recent_affinities() -> None:
    food = [CategoryAffinity(category="restaurant", score=5.0)]
    culture = [CategoryAffinity(category="museum", score=5.0)]

    assert implicit_preferences_cache_token([]) == "none"
    assert implicit_preferences_cache_token(food) != implicit_preferences_cache_token(culture)


def test_empty_categories_do_not_restrict_database_search() -> None:
    assert expanded_database_categories([]) == []


def test_budget_filter_uses_provider_price_levels() -> None:
    free = place_record("Free park", "PRICE_LEVEL_FREE")
    premium = place_record("Premium dinner", "PRICE_LEVEL_EXPENSIVE")

    assert filter_records_by_budget([free, premium], "free") == [free]


def test_provider_refresh_trigger_detects_stale_google_records() -> None:
    fresh = place_record("Fresh museum", None)
    stale = place_record(
        "Stale museum",
        None,
        data_freshness_at=datetime.now(UTC) - timedelta(hours=96),
    )

    assert not records_have_stale_provider_data([fresh], stale_after_hours=72)
    assert records_have_stale_provider_data([fresh, stale], stale_after_hours=72)


def test_tourist_attribute_filters_use_enrichment_signals() -> None:
    short_stop = place_record("Quick gallery", None, estimated_visit_minutes=45)
    long_stop = place_record("Long museum", None, estimated_visit_minutes=120)

    assert filter_records_by_tourist_attributes(
        [short_stop, long_stop],
        ["short_visit"],
    ) == [short_stop]


def test_discovery_cache_key_includes_report_signal_token() -> None:
    service = DiscoveryService(
        places_repository=FakePlacesRepository(),
        preferences_repository=FakePreferencesRepository(),
        personalization_repository=FakePersonalizationRepository(),
        redis=FakeRedis(None),
        cache_ttl_seconds=300,
    )
    request = DiscoveryNearbyRequest(latitude=32.0853, longitude=34.7818, limit=1)

    key = service.cache_key(
        request,
        None,
        None,
        [],
        "reports:1:1770000000:0",
    )

    assert f":{DISCOVERY_CACHE_VERSION}:" in key
    assert key.endswith(":reports:1:1770000000:0")


def test_discovery_cache_decoder_accepts_text_only() -> None:
    assert decode_cached_value("cached-json") == "cached-json"
    assert decode_cached_value(b"cached-json") == "cached-json"
    assert decode_cached_value("") is None
    assert decode_cached_value(b"") is None
    assert decode_cached_value(b"\xff") is None
    assert decode_cached_value({"cached": True}) is None


def test_discovery_cache_decoder_rejects_oversized_payloads() -> None:
    oversized = "x" * (MAX_DISCOVERY_CACHE_CHARS + 1)

    assert discovery_cache_payload_too_large(oversized)
    assert decode_cached_value(oversized) is None
    assert decode_cached_value(oversized.encode("utf-8")) is None


async def test_discovery_cache_setex_skips_oversized_payloads() -> None:
    redis = FakeRedis(None)

    await cache_setex(redis, "discovery:key", 300, "x" * (MAX_DISCOVERY_CACHE_CHARS + 1))

    assert redis.cached_values == []


async def test_discovery_cache_get_decodes_byte_values() -> None:
    redis = FakeRedis(b'{"source":"database","stale":false,"results":[]}')

    assert await cache_get(redis, "discovery:key") == (
        '{"source":"database","stale":false,"results":[]}'
    )
    assert redis.deleted_keys == []


async def test_discovery_cache_get_deletes_malformed_redis_payloads() -> None:
    redis = FakeRedis(b"\xff")

    assert await cache_get(redis, "discovery:key") is None
    assert redis.deleted_keys == ["discovery:key"]


async def test_discovery_cache_get_deletes_empty_redis_payloads() -> None:
    redis = FakeRedis("")

    assert await cache_get(redis, "discovery:key") is None
    assert redis.deleted_keys == ["discovery:key"]


async def test_discovery_discards_invalid_cached_payload() -> None:
    redis = FakeRedis("{not-json")
    service = DiscoveryService(
        places_repository=FakePlacesRepository(),
        preferences_repository=FakePreferencesRepository(),
        personalization_repository=FakePersonalizationRepository(),
        redis=redis,
        cache_ttl_seconds=300,
    )

    response = await service.nearby(
        DiscoveryNearbyRequest(latitude=32.0853, longitude=34.7818, limit=1),
        user=None,
    )

    assert response.source == "database"
    assert redis.deleted_keys
    assert redis.cached_values


async def test_discovery_discards_stale_cached_payload() -> None:
    redis = FakeRedis('{"source":"database","stale":true,"results":[]}')
    service = DiscoveryService(
        places_repository=FakePlacesRepository(),
        preferences_repository=FakePreferencesRepository(),
        personalization_repository=FakePersonalizationRepository(),
        redis=redis,
        cache_ttl_seconds=300,
    )

    response = await service.nearby(
        DiscoveryNearbyRequest(latitude=32.0853, longitude=34.7818, limit=1),
        user=None,
    )

    assert response.source == "database"
    assert response.stale is False
    assert redis.deleted_keys
    assert redis.cached_values


async def test_discovery_marks_database_fallback_stale_when_provider_fails() -> None:
    redis = FakeRedis(None)
    service = DiscoveryService(
        places_repository=FakePlacesRepository(),
        preferences_repository=FakePreferencesRepository(),
        personalization_repository=FakePersonalizationRepository(),
        redis=redis,
        cache_ttl_seconds=300,
        places_provider_factory=FailingPlacesProvider,
    )

    response = await service.nearby(
        DiscoveryNearbyRequest(latitude=32.0853, longitude=34.7818, limit=2),
        user=None,
    )

    assert response.source == "database"
    assert response.stale is True
    assert redis.cached_values == []


async def test_discovery_continues_when_cache_is_unavailable() -> None:
    service = DiscoveryService(
        places_repository=FakePlacesRepository(),
        preferences_repository=FakePreferencesRepository(),
        personalization_repository=FakePersonalizationRepository(),
        redis=FailingRedis(),
        cache_ttl_seconds=300,
    )

    response = await service.nearby(
        DiscoveryNearbyRequest(latitude=32.0853, longitude=34.7818, limit=1),
        user=None,
    )

    assert response.source == "database"


def place_record(
    name: str,
    price_level: str | None,
    *,
    estimated_visit_minutes: int | None = None,
    data_freshness_at: datetime | None = None,
) -> PlaceRecord:
    return PlaceRecord(
        place_id=uuid4(),
        provider_primary="google_places",
        provider_place_id=name,
        name=name,
        category_labels=[],
        latitude=32.0,
        longitude=34.0,
        distance_meters=100,
        rating=None,
        review_count=None,
        price_level=price_level,
        address=None,
        opening_hours=None,
        photos=[],
        business_status="OPERATIONAL",
        moderation_status="approved",
        data_freshness_at=data_freshness_at or datetime.now(UTC),
        summary=None,
        tourist_appeal=None,
        best_for=[],
        best_time_to_visit=None,
        estimated_visit_minutes=estimated_visit_minutes,
        practical_notes=[],
        hidden_gem_score=None,
        photo_spot_score=None,
        family_friendly=None,
        rainy_day_friendly=None,
        accessibility_notes=None,
        website_uri=None,
        phone_number=None,
        tourist_quality_score=None,
        safety_score=None,
        editorial_tags=[],
        trending_score_7d=0.0,
    )


class FakeRedis:
    def __init__(self, payload: object) -> None:
        self.payload = payload
        self.deleted_keys: list[str] = []
        self.cached_values: list[str] = []

    async def get(self, key: str) -> object:
        return self.payload

    async def delete(self, key: str) -> None:
        self.deleted_keys.append(key)

    async def setex(self, key: str, ttl_seconds: int, value: str) -> None:
        self.cached_values.append(value)


class FailingRedis:
    async def get(self, key: str) -> str | None:
        raise RedisError("unavailable")

    async def delete(self, key: str) -> None:
        raise RedisError("unavailable")

    async def setex(self, key: str, ttl_seconds: int, value: str) -> None:
        raise RedisError("unavailable")


class FakePlacesRepository:
    async def discovery_report_cache_token(self) -> str:
        return "reports:0:0:0"

    async def search_nearby(self, **_: object) -> list[PlaceRecord]:
        return [place_record("Museum", None)]


class FakePreferencesRepository:
    async def get(self, user_id: object) -> None:
        return None


class FakePersonalizationRepository:
    async def recent_category_affinities(self, user_id: object) -> list[CategoryAffinity]:
        return []


class FailingPlacesProvider:
    async def search_nearby(
        self,
        request: SearchNearbyPlacesInput,
    ) -> list[ExternalPlaceResult]:
        raise ApiError(503, "provider_unavailable", "Provider failed.")

    async def aclose(self) -> None:
        return None


def user_preferences(
    *,
    interests: list[str],
    walking_preference: str | None,
) -> UserPreferences:
    return UserPreferences(
        user_id=uuid4(),
        interests=interests,
        budget_preference=None,
        walking_preference=walking_preference,
        travel_pace=None,
        language_code="en",
        accessibility_needs={},
        avoided_categories=[],
        food_restrictions=[],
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
