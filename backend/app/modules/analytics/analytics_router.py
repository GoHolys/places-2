from hashlib import sha256

from fastapi import APIRouter, Depends

from app.core.rate_limits import check_rate_limit
from app.core.redis import get_redis
from app.modules.analytics.analytics_repository import AnalyticsRepository
from app.modules.analytics.analytics_schemas import PlaceEventRequest
from app.modules.analytics.analytics_service import AnalyticsService
from app.modules.common import SessionDep, optional_user

router = APIRouter()
ANALYTICS_ACTOR_EVENTS_PER_MINUTE_LIMIT = 120
ANALYTICS_IMPRESSION_EVENTS_PER_PLACE_MINUTE_LIMIT = 60
ANALYTICS_INTERACTION_EVENTS_PER_PLACE_MINUTE_LIMIT = 20
ANALYTICS_RATE_LIMIT_WINDOW_SECONDS = 60


def analytics_service(session: SessionDep) -> AnalyticsService:
    return AnalyticsService(AnalyticsRepository(session))


@router.post("/place", status_code=204)
async def record_place_event(
    request: PlaceEventRequest,
    redis=Depends(get_redis),
    user=Depends(optional_user),
    service: AnalyticsService = Depends(analytics_service),
):
    user_id = user.id if user else None
    actor, place = service.rate_limit_identity(user_id=user_id, request=request)
    actor_allowed = await check_rate_limit(
        redis,
        key=analytics_actor_rate_limit_key(actor=actor),
        limit=ANALYTICS_ACTOR_EVENTS_PER_MINUTE_LIMIT,
        window_seconds=ANALYTICS_RATE_LIMIT_WINDOW_SECONDS,
        fail_open=False,
    )
    if not actor_allowed:
        return
    allowed = await check_rate_limit(
        redis,
        key=analytics_rate_limit_key(
            actor=actor,
            event_type=request.event_type,
            place=place,
        ),
        limit=analytics_place_event_limit(request.event_type),
        window_seconds=ANALYTICS_RATE_LIMIT_WINDOW_SECONDS,
        fail_open=False,
    )
    if not allowed:
        return
    await service.record_place_event(
        user_id=user_id,
        user_role=user.role if user else None,
        request=request,
    )


def analytics_place_event_limit(event_type: str) -> int:
    if event_type == "impression":
        return ANALYTICS_IMPRESSION_EVENTS_PER_PLACE_MINUTE_LIMIT
    return ANALYTICS_INTERACTION_EVENTS_PER_PLACE_MINUTE_LIMIT


def analytics_actor_rate_limit_key(*, actor: str) -> str:
    actor_hash = sha256(actor.encode("utf-8")).hexdigest()[:20]
    return f"event_actor:{actor_hash}"


def analytics_rate_limit_key(*, actor: str, event_type: str, place: str) -> str:
    actor_hash = sha256(actor.encode("utf-8")).hexdigest()[:20]
    place_hash = sha256(place.encode("utf-8")).hexdigest()[:20]
    return f"event:{event_type}:{actor_hash}:{place_hash}"
