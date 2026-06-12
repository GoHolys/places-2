from uuid import UUID

from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Place, UserPlaceEvent
from app.modules.analytics.analytics_schemas import PlaceEventRequest, rounded_event_coordinate

TRENDING_DEDUPE_EVENT_TYPES = {
    "save",
    "directions_tap",
    "open_details",
    "share",
    "rating_submitted",
}
PERSONALIZATION_DEDUPE_EVENT_TYPES = {
    "skip",
    "place_detail_time_spent",
}
DEDUPED_PLACE_EVENT_TYPES = TRENDING_DEDUPE_EVENT_TYPES | PERSONALIZATION_DEDUPE_EVENT_TYPES
TRENDING_DUPLICATE_EVENT_WINDOW_MINUTES = 10


def accepts_public_place_events(
    moderation_status: str | None,
    business_status: str | None = None,
) -> bool:
    return moderation_status == "approved" and business_status != "CLOSED_PERMANENTLY"


def should_dedupe_place_event(event_type: str) -> bool:
    return event_type in DEDUPED_PLACE_EVENT_TYPES


class AnalyticsRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def accepts_place_events(self, place_id: UUID) -> bool:
        row = await self.session.execute(
            select(Place.moderation_status, Place.business_status).where(Place.id == place_id)
        )
        place = row.one_or_none()
        if place is None:
            return False
        moderation_status, business_status = place
        return accepts_public_place_events(moderation_status, business_status)

    async def has_recent_duplicate_place_event(
        self,
        *,
        user_id: UUID | None,
        request: PlaceEventRequest,
    ) -> bool:
        if request.place_id is None or not should_dedupe_place_event(request.event_type):
            return False
        statement = (
            select(UserPlaceEvent.id)
            .where(UserPlaceEvent.place_id == request.place_id)
            .where(UserPlaceEvent.event_type == request.event_type)
            .where(
                UserPlaceEvent.created_at
                >= func.now()
                - text(f"interval '{TRENDING_DUPLICATE_EVENT_WINDOW_MINUTES} minutes'")
            )
            .limit(1)
        )
        if user_id is not None:
            statement = statement.where(UserPlaceEvent.user_id == user_id)
        else:
            statement = statement.where(UserPlaceEvent.user_id.is_(None)).where(
                UserPlaceEvent.anonymous_session_id == request.anonymous_session_id
            )
        result = await self.session.execute(statement)
        return result.scalar_one_or_none() is not None

    async def record_place_event(self, *, user_id: UUID | None, request: PlaceEventRequest) -> None:
        rounded_latitude = rounded_event_coordinate(request.latitude)
        rounded_longitude = rounded_event_coordinate(request.longitude)
        self.session.add(
            UserPlaceEvent(
                user_id=user_id,
                anonymous_session_id=anonymous_session_id_for_event(
                    user_id=user_id,
                    anonymous_session_id=request.anonymous_session_id,
                ),
                place_id=request.place_id,
                event_type=request.event_type,
                latitude=rounded_latitude,
                longitude=rounded_longitude,
                metadata_json=request.metadata,
            )
        )


def anonymous_session_id_for_event(
    *,
    user_id: UUID | None,
    anonymous_session_id: str | None,
) -> str | None:
    if user_id is not None:
        return None
    return anonymous_session_id
