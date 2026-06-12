import json
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from hashlib import sha256
from typing import Protocol

import structlog
from pydantic import ValidationError
from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.core.errors import ApiError
from app.core.logging import safe_log_error
from app.jobs.dispatch import enqueue_missing_place_enrichment
from app.models import UserPreferences
from app.modules.discovery.discovery_explanations import recommendation_reason
from app.modules.discovery.discovery_ranking import RankingPreferences, rank_places
from app.modules.discovery.discovery_schemas import DiscoveryNearbyRequest, DiscoveryNearbyResponse
from app.modules.personalization.personalization_repository import (
    CategoryAffinity,
    PersonalizationRepository,
)
from app.modules.places.google_places import GooglePlacesProvider
from app.modules.places.places_providers import included_google_types
from app.modules.places.places_repository import PlaceRecord, PlacesRepository
from app.modules.places.places_schemas import ExternalPlaceResult, SearchNearbyPlacesInput
from app.modules.places.places_service import summary_response
from app.modules.preferences.preferences_repository import PreferencesRepository

logger = structlog.get_logger(__name__)

DISCOVERY_CACHE_VERSION = "v4"
MAX_DISCOVERY_CACHE_CHARS = 1_000_000


class PlacesSearchProvider(Protocol):
    async def search_nearby(
        self,
        request: SearchNearbyPlacesInput,
    ) -> list[ExternalPlaceResult]:
        ...

    async def aclose(self) -> None:
        ...


class DiscoveryService:
    def __init__(
        self,
        *,
        places_repository: PlacesRepository,
        preferences_repository: PreferencesRepository,
        personalization_repository: PersonalizationRepository,
        redis: Redis,
        cache_ttl_seconds: int,
        provider_stale_after_hours: int = 72,
        places_provider_factory: Callable[[], PlacesSearchProvider] = GooglePlacesProvider,
    ) -> None:
        self.places_repository = places_repository
        self.preferences_repository = preferences_repository
        self.personalization_repository = personalization_repository
        self.redis = redis
        self.cache_ttl_seconds = cache_ttl_seconds
        self.provider_stale_after_hours = provider_stale_after_hours
        self.places_provider_factory = places_provider_factory

    def cache_key(
        self,
        request: DiscoveryNearbyRequest,
        user_id: str | None,
        preferences: UserPreferences | None,
        implicit_affinities: list[CategoryAffinity],
        report_signal_token: str,
    ) -> str:
        filters_hash = sha256(
            json.dumps(request.filters.model_dump(mode="json"), sort_keys=True).encode("utf-8")
        ).hexdigest()[:16]
        audience_part = "authenticated" if user_id else "guest"
        radius_meters = effective_radius_meters(request)
        preferences_part = preferences_cache_token(preferences)
        implicit_part = implicit_preferences_cache_token(implicit_affinities)
        return (
            f"discovery:{encode_geohash(request.latitude, request.longitude)}:"
            f"{radius_meters}:{filters_hash}:{request.language_code}:{DISCOVERY_CACHE_VERSION}:"
            f"{audience_part}:{preferences_part}:{implicit_part}:{report_signal_token}"
        )

    async def nearby(self, request: DiscoveryNearbyRequest, user) -> DiscoveryNearbyResponse:
        preferences_row = await self.preferences_repository.get(user.id) if user else None
        implicit_affinities = (
            await self.personalization_repository.recent_category_affinities(user.id)
            if user
            else []
        )
        report_signal_token = await self.places_repository.discovery_report_cache_token()
        cache_key = self.cache_key(
            request,
            str(user.id) if user else None,
            preferences_row,
            implicit_affinities,
            report_signal_token,
        )
        radius_meters = effective_radius_meters(request)
        cached = await cache_get(self.redis, cache_key)
        if cached:
            try:
                data = json.loads(cached)
                response = DiscoveryNearbyResponse.model_validate(data)
                if response.stale:
                    await cache_delete(self.redis, cache_key)
                else:
                    return response.model_copy(update={"source": "cache"})
            except (json.JSONDecodeError, ValidationError):
                await cache_delete(self.redis, cache_key)

        preferences = RankingPreferences(
            interests=preferences_row.interests if preferences_row else [],
            budget_preference=request.filters.budget
            or (preferences_row.budget_preference if preferences_row else None),
            walking_preference="nearby_only"
            if request.filters.walkable is True
            else (preferences_row.walking_preference if preferences_row else None),
            travel_pace=preferences_row.travel_pace if preferences_row else None,
            implicit_interests=[affinity.category for affinity in implicit_affinities],
            avoided_categories=preferences_row.avoided_categories if preferences_row else [],
            accessibility_needs=preferences_row.accessibility_needs if preferences_row else {},
            food_restrictions=preferences_row.food_restrictions if preferences_row else [],
        )

        query_limit = max(request.limit * 3, 30)
        db_categories = expanded_database_categories(request.filters.categories)
        records = await self.places_repository.search_nearby(
            latitude=request.latitude,
            longitude=request.longitude,
            radius_meters=radius_meters,
            limit=query_limit,
            categories=db_categories,
        )

        refreshed = False
        provider_data_written = False
        provider_failed = False
        external: list[ExternalPlaceResult] = []
        if len(records) < request.limit or records_have_stale_provider_data(
            records,
            stale_after_hours=self.provider_stale_after_hours,
        ):
            try:
                provider = self.places_provider_factory()
                try:
                    external = await provider.search_nearby(
                        SearchNearbyPlacesInput(
                            latitude=request.latitude,
                            longitude=request.longitude,
                            radius_meters=radius_meters,
                            included_types=included_google_types(request.filters.categories),
                            language_code=request.language_code,
                            open_now=request.filters.open_now,
                            max_results=min(20, max(request.limit, 10)),
                        )
                    )
                finally:
                    await close_search_provider(provider)
                await self.places_repository.upsert_external_places(external)
                await self.places_repository.session.flush()
                provider_data_written = bool(external)
                refreshed = bool(external)
                records = await self.places_repository.search_nearby(
                    latitude=request.latitude,
                    longitude=request.longitude,
                    radius_meters=radius_meters,
                    limit=query_limit,
                    categories=db_categories,
                )
            except ApiError as exc:
                if not records:
                    raise exc
                provider_failed = True

        records = filter_records_by_budget(records, request.filters.budget)
        records = filter_records_by_tourist_attributes(records, request.filters.categories)
        ranked = rank_places(
            records,
            preferences=preferences,
            open_now_required=request.filters.open_now is True,
            min_rating=request.filters.min_rating,
            limit=request.limit,
        )
        results = []
        for item in ranked:
            response = summary_response(item.place)
            response.score = item.score
            response.reason = recommendation_reason(
                item,
                preferences.interests,
                preferences.food_restrictions,
                preferences.travel_pace,
            )
            results.append(response)

        source = "database_provider_refreshed" if refreshed else "database"
        response = DiscoveryNearbyResponse(
            results=results,
            source=source,
            stale=provider_failed,
        )
        if provider_data_written:
            await self.places_repository.session.commit()
            enqueue_missing_place_enrichment(limit=min(25, len(external)))
        if not provider_failed:
            await cache_setex(
                self.redis,
                cache_key,
                self.cache_ttl_seconds,
                response.model_dump_json(),
            )
        return response


async def close_search_provider(provider: PlacesSearchProvider) -> None:
    try:
        await provider.aclose()
    except Exception as exc:  # noqa: BLE001
        logger.warning(
            "places_provider_close_failed",
            error_type=type(exc).__name__,
        )


async def cache_get(redis: Redis, key: str) -> str | None:
    try:
        value = await redis.get(key)
    except RedisError as exc:
        logger.warning(
            "discovery_cache_get_failed",
            key=key,
            error=safe_log_error(exc),
            error_type=type(exc).__name__,
        )
        return None
    decoded = decode_cached_value(value)
    if value is not None and decoded is None:
        await cache_delete(redis, key)
    return decoded


def decode_cached_value(value: object) -> str | None:
    if isinstance(value, str):
        if not value:
            return None
        if discovery_cache_payload_too_large(value):
            return None
        return value
    if isinstance(value, bytes):
        if not value:
            return None
        if discovery_cache_payload_too_large(value):
            return None
        try:
            return value.decode("utf-8")
        except UnicodeDecodeError:
            return None
    return None


def discovery_cache_payload_too_large(value: object) -> bool:
    return isinstance(value, (str, bytes)) and len(value) > MAX_DISCOVERY_CACHE_CHARS


async def cache_delete(redis: Redis, key: str) -> None:
    try:
        await redis.delete(key)
    except RedisError as exc:
        logger.warning(
            "discovery_cache_delete_failed",
            key=key,
            error=safe_log_error(exc),
            error_type=type(exc).__name__,
        )


async def cache_setex(redis: Redis, key: str, ttl_seconds: int, value: str) -> None:
    if discovery_cache_payload_too_large(value):
        logger.warning("discovery_cache_set_skipped", key=key, reason="payload_too_large")
        return
    try:
        await redis.setex(key, ttl_seconds, value)
    except RedisError as exc:
        logger.warning(
            "discovery_cache_set_failed",
            key=key,
            error=safe_log_error(exc),
            error_type=type(exc).__name__,
        )


def effective_radius_meters(request: DiscoveryNearbyRequest) -> int:
    if request.filters.walkable is True:
        return min(request.radius_meters, 1500)
    return request.radius_meters


def preferences_cache_token(preferences: UserPreferences | None) -> str:
    if preferences is None:
        return "none"
    payload = {
        "interests": sorted(preferences.interests),
        "budget_preference": preferences.budget_preference,
        "walking_preference": preferences.walking_preference,
        "travel_pace": preferences.travel_pace,
        "language_code": preferences.language_code,
        "avoided_categories": sorted(preferences.avoided_categories),
        "food_restrictions": sorted(preferences.food_restrictions),
        "accessibility_needs": preferences.accessibility_needs,
    }
    return sha256(json.dumps(payload, sort_keys=True).encode("utf-8")).hexdigest()[:12]


def implicit_preferences_cache_token(affinities: list[CategoryAffinity]) -> str:
    if not affinities:
        return "none"
    payload = [
        {"category": affinity.category, "score": round(affinity.score, 2)}
        for affinity in affinities
    ]
    return sha256(json.dumps(payload, sort_keys=True).encode("utf-8")).hexdigest()[:12]


def encode_geohash(latitude: float, longitude: float, precision: int = 7) -> str:
    base32 = "0123456789bcdefghjkmnpqrstuvwxyz"
    lat_interval = [-90.0, 90.0]
    lon_interval = [-180.0, 180.0]
    bits = [16, 8, 4, 2, 1]
    geohash = []
    bit = 0
    ch = 0
    even = True
    while len(geohash) < precision:
        if even:
            mid = (lon_interval[0] + lon_interval[1]) / 2
            if longitude >= mid:
                ch |= bits[bit]
                lon_interval[0] = mid
            else:
                lon_interval[1] = mid
        else:
            mid = (lat_interval[0] + lat_interval[1]) / 2
            if latitude >= mid:
                ch |= bits[bit]
                lat_interval[0] = mid
            else:
                lat_interval[1] = mid
        even = not even
        if bit < 4:
            bit += 1
        else:
            geohash.append(base32[ch])
            bit = 0
            ch = 0
    return "".join(geohash)


def expanded_database_categories(categories: list[str]) -> list[str]:
    if not categories:
        return []
    expanded: list[str] = []
    for category in [*categories, *included_google_types(categories)]:
        if category not in expanded:
            expanded.append(category)
    return expanded


def filter_records_by_budget(records: list[PlaceRecord], budget: str | None) -> list[PlaceRecord]:
    if budget is None:
        return records
    allowed = {
        "free": {"PRICE_LEVEL_FREE"},
        "budget": {"PRICE_LEVEL_FREE", "PRICE_LEVEL_INEXPENSIVE"},
        "mid_range": {"PRICE_LEVEL_MODERATE"},
        "premium": {"PRICE_LEVEL_EXPENSIVE", "PRICE_LEVEL_VERY_EXPENSIVE"},
    }.get(budget)
    if not allowed:
        return records
    return [record for record in records if record.price_level in allowed]


def records_have_stale_provider_data(
    records: list[PlaceRecord],
    *,
    stale_after_hours: int,
) -> bool:
    if not records:
        return False
    stale_before = datetime.now(UTC) - timedelta(hours=stale_after_hours)
    return any(
        record.provider_primary == "google_places"
        and record.data_freshness_at < stale_before
        for record in records
    )


TOURIST_ATTRIBUTE_FILTERS = {
    "hidden_gems",
    "photo_spots",
    "family",
    "rainy_day",
    "romantic",
    "short_visit",
}


def filter_records_by_tourist_attributes(
    records: list[PlaceRecord],
    selected_categories: list[str],
) -> list[PlaceRecord]:
    selected_attributes = [
        category for category in selected_categories if category in TOURIST_ATTRIBUTE_FILTERS
    ]
    if not selected_attributes:
        return records
    return [
        record
        for record in records
        if all(
            record_matches_tourist_attribute(record, attribute)
            for attribute in selected_attributes
        )
    ]


def record_matches_tourist_attribute(record: PlaceRecord, attribute: str) -> bool:
    categories = set(record.category_labels)
    tags = set(record.editorial_tags)
    if attribute == "hidden_gems":
        return (record.hidden_gem_score or 0.0) >= 0.65 or "hidden_gems" in tags
    if attribute == "photo_spots":
        return (record.photo_spot_score or 0.0) >= 0.65 or "photo_spots" in tags
    if attribute == "family":
        return record.family_friendly is True or bool(
            {"family", "amusement_park", "zoo", "aquarium"}.intersection(tags | categories)
        )
    if attribute == "rainy_day":
        return record.rainy_day_friendly is True or bool(
            {"rainy_day", "museum", "art_gallery", "shopping_mall", "cafe"}.intersection(
                tags | categories
            )
        )
    if attribute == "romantic":
        return "romantic" in tags or bool({"park", "restaurant"}.intersection(categories))
    if attribute == "short_visit":
        return (
            (record.estimated_visit_minutes is not None and record.estimated_visit_minutes <= 60)
            or "short_visit" in tags
        )
    return True
