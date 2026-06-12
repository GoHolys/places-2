from uuid import UUID

from app.core.errors import ApiError
from app.models import UserRole
from app.modules.analytics.analytics_repository import AnalyticsRepository
from app.modules.analytics.analytics_schemas import PlaceEventRequest
from app.modules.user_locks import active_user_exists_for_update


def is_internal_analytics_actor(user_role: str | None) -> bool:
    return user_role == UserRole.admin.value


class AnalyticsService:
    def __init__(self, repository: AnalyticsRepository) -> None:
        self.repository = repository

    def rate_limit_identity(
        self,
        *,
        user_id: UUID | None,
        request: PlaceEventRequest,
    ) -> tuple[str, str]:
        if user_id is None and not request.anonymous_session_id:
            raise ApiError(
                400,
                "anonymous_session_required",
                "Anonymous session id is required for unauthenticated events.",
            )
        actor = str(user_id) if user_id else request.anonymous_session_id or "anonymous"
        place = str(request.place_id) if request.place_id else "global"
        return actor, place

    async def record_place_event(
        self,
        *,
        user_id: UUID | None,
        user_role: str | None,
        request: PlaceEventRequest,
    ) -> None:
        if is_internal_analytics_actor(user_role):
            return
        if user_id is not None and not await active_user_exists_for_update(
            self.repository.session,
            user_id,
        ):
            return
        if request.place_id and not await self.repository.accepts_place_events(request.place_id):
            raise ApiError(404, "place_not_found", "Place was not found.")
        if await self.repository.has_recent_duplicate_place_event(user_id=user_id, request=request):
            return
        await self.repository.record_place_event(user_id=user_id, request=request)
        await self.repository.session.commit()
