from hashlib import sha256

from fastapi import APIRouter, Depends, Request as HttpRequest

from app.core.config import get_settings
from app.core.errors import ApiError
from app.core.rate_limits import check_rate_limit, client_ip
from app.core.redis import get_redis
from app.modules.common import SessionDep, optional_user
from app.modules.discovery.discovery_schemas import DiscoveryNearbyRequest, DiscoveryNearbyResponse
from app.modules.discovery.discovery_service import DiscoveryService
from app.modules.personalization.personalization_repository import PersonalizationRepository
from app.modules.places.places_repository import PlacesRepository
from app.modules.preferences.preferences_repository import PreferencesRepository

router = APIRouter()
DISCOVERY_RATE_LIMIT = 180
DISCOVERY_RATE_WINDOW_SECONDS = 60 * 10


def discovery_service(session: SessionDep, redis=Depends(get_redis)) -> DiscoveryService:
    settings = get_settings()
    return DiscoveryService(
        places_repository=PlacesRepository(session),
        preferences_repository=PreferencesRepository(session),
        personalization_repository=PersonalizationRepository(session),
        redis=redis,
        cache_ttl_seconds=settings.discovery_cache_ttl_seconds,
        provider_stale_after_hours=settings.provider_stale_after_hours,
    )


@router.post("/nearby", response_model=DiscoveryNearbyResponse)
async def nearby(
    request: DiscoveryNearbyRequest,
    http_request: HttpRequest,
    redis=Depends(get_redis),
    user=Depends(optional_user),
    service: DiscoveryService = Depends(discovery_service),
):
    await enforce_discovery_rate_limit(redis, http_request, user=user, request=request)
    return await service.nearby(request, user)


async def enforce_discovery_rate_limit(
    redis,
    http_request: HttpRequest,
    *,
    user,
    request: DiscoveryNearbyRequest,
) -> None:
    settings = get_settings()
    actor = discovery_rate_limit_actor(
        user_id=str(user.id) if user else None,
        anonymous_session_id=request.anonymous_session_id,
        ip_address=client_ip(http_request, trust_forwarded_for=settings.trust_forwarded_for),
    )
    allowed = await check_rate_limit(
        redis,
        key=discovery_rate_limit_key(actor),
        limit=DISCOVERY_RATE_LIMIT,
        window_seconds=DISCOVERY_RATE_WINDOW_SECONDS,
        fail_open=False,
    )
    if not allowed:
        raise ApiError(
            429,
            "discovery_rate_limit_exceeded",
            "Too many discovery requests. Try again shortly.",
        )


def discovery_rate_limit_actor(
    *,
    user_id: str | None,
    anonymous_session_id: str | None,
    ip_address: str,
) -> str:
    if user_id:
        return f"user:{user_id}"
    if anonymous_session_id:
        return f"session:{anonymous_session_id}"
    return f"ip:{ip_address}"


def discovery_rate_limit_key(actor: str) -> str:
    actor_hash = sha256(actor.encode("utf-8")).hexdigest()[:20]
    return f"discovery_rate:{actor_hash}"
