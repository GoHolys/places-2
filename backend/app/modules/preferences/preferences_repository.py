from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import UserPreferences
from app.modules.preferences.preferences_schemas import PreferencesUpdate


class PreferencesRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get(self, user_id: UUID) -> UserPreferences | None:
        result = await self.session.execute(
            select(UserPreferences).where(UserPreferences.user_id == user_id)
        )
        return result.scalar_one_or_none()

    async def upsert(self, user_id: UUID, update: PreferencesUpdate) -> UserPreferences:
        existing = await self.get(user_id)
        data = update.model_dump()
        if existing is None:
            existing = UserPreferences(user_id=user_id, **data)
            self.session.add(existing)
        else:
            for key, value in data.items():
                setattr(existing, key, value)
        await self.session.flush()
        return existing
