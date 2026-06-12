from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import delete, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    AuditLog,
    PlaceReport,
    RefreshToken,
    SavedPlace,
    User,
    UserPlaceEvent,
    UserPreferences,
)
from app.modules.user_locks import active_user_exists_for_update


class UsersRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def soft_delete_user(self, user_id: UUID) -> None:
        if not await active_user_exists_for_update(self.session, user_id):
            return
        now = datetime.now(UTC)
        await self.session.execute(
            delete(SavedPlace).where(SavedPlace.user_id == user_id)
        )
        await self.session.execute(
            delete(UserPreferences).where(UserPreferences.user_id == user_id)
        )
        await self.session.execute(
            update(UserPlaceEvent)
            .where(UserPlaceEvent.user_id == user_id)
            .values(**deleted_user_event_anonymization_values())
        )
        await self.session.execute(
            update(PlaceReport).where(PlaceReport.user_id == user_id).values(user_id=None)
        )
        await self.session.execute(
            update(AuditLog).where(AuditLog.actor_user_id == user_id).values(actor_user_id=None)
        )
        await self.session.execute(
            update(User)
            .where(User.id == user_id)
            .values(**deleted_user_values(now))
        )
        await self.session.execute(
            delete(RefreshToken).where(RefreshToken.user_id == user_id)
        )


def deleted_user_event_anonymization_values() -> dict[str, object]:
    return {
        "user_id": None,
        "anonymous_session_id": None,
        "place_id": None,
        "latitude": None,
        "longitude": None,
        "metadata_json": {},
    }


def deleted_user_values(deleted_at: datetime) -> dict[str, object]:
    return {
        "email": None,
        "password_hash": None,
        "display_name": None,
        "avatar_url": None,
        "auth_provider": "deleted",
        "role": "user",
        "deleted_at": deleted_at,
        "updated_at": deleted_at,
    }
