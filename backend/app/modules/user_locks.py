from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ApiError
from app.models import User


async def active_user_exists_for_update(session: AsyncSession, user_id: UUID) -> bool:
    locked_user_id = await session.scalar(
        select(User.id)
        .where(User.id == user_id, User.deleted_at.is_(None))
        .with_for_update()
    )
    return locked_user_id is not None


async def require_active_user_for_update(session: AsyncSession, user_id: UUID) -> None:
    if not await active_user_exists_for_update(session, user_id):
        raise ApiError(401, "not_authenticated", "Authentication is required.")
