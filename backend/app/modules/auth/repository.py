from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import RefreshToken, User
from app.modules.schema_validation import normalize_display_name, normalize_email_address


class AuthRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get_user_by_email(self, email: str) -> User | None:
        result = await self.session.execute(
            select(User).where(User.email == email.lower(), User.deleted_at.is_(None))
        )
        return result.scalar_one_or_none()

    async def get_user_by_id(self, user_id: UUID) -> User | None:
        result = await self.session.execute(
            select(User).where(User.id == user_id, User.deleted_at.is_(None))
        )
        return result.scalar_one_or_none()

    async def get_user_by_id_for_update(self, user_id: UUID) -> User | None:
        result = await self.session.execute(
            select(User)
            .where(User.id == user_id, User.deleted_at.is_(None))
            .with_for_update()
        )
        return result.scalar_one_or_none()

    async def create_user(
        self,
        *,
        email: str | None,
        password_hash: str | None,
        display_name: str | None,
        auth_provider: str,
    ) -> User:
        user = User(
            email=_safe_email(email),
            password_hash=password_hash,
            display_name=_safe_display_name(display_name),
            auth_provider=auth_provider,
        )
        self.session.add(user)
        await self.session.flush()
        return user

    async def upgrade_guest_user(
        self,
        *,
        user: User,
        email: str,
        password_hash: str,
        display_name: str | None,
    ) -> User:
        user.email = _safe_email(email)
        user.password_hash = password_hash
        user.display_name = _safe_display_name(display_name)
        user.auth_provider = "email"
        user.updated_at = datetime.now(UTC)
        await self.session.flush()
        return user

    async def store_refresh_token(
        self,
        *,
        user_id: UUID,
        token_hash: str,
        expires_at: datetime,
    ) -> None:
        self.session.add(
            RefreshToken(user_id=user_id, token_hash=token_hash, expires_at=expires_at)
        )

    async def get_refresh_token(self, token_hash: str) -> RefreshToken | None:
        result = await self.session.execute(
            select(RefreshToken)
            .where(
                RefreshToken.token_hash == token_hash,
                RefreshToken.revoked_at.is_(None),
                RefreshToken.expires_at > datetime.now(UTC),
            )
            .with_for_update()
        )
        return result.scalar_one_or_none()

    async def get_any_refresh_token(self, token_hash: str) -> RefreshToken | None:
        result = await self.session.execute(
            select(RefreshToken).where(RefreshToken.token_hash == token_hash)
        )
        return result.scalar_one_or_none()

    async def revoke_refresh_token(self, token_hash: str) -> None:
        await self.session.execute(
            update(RefreshToken)
            .where(RefreshToken.token_hash == token_hash, RefreshToken.revoked_at.is_(None))
            .values(revoked_at=datetime.now(UTC))
        )

    async def revoke_user_refresh_tokens(self, user_id: UUID) -> None:
        await self.session.execute(
            update(RefreshToken)
            .where(RefreshToken.user_id == user_id, RefreshToken.revoked_at.is_(None))
            .values(revoked_at=datetime.now(UTC))
        )


def _safe_display_name(value: str | None) -> str | None:
    normalized = normalize_display_name(value)
    return normalized if isinstance(normalized, str) else None


def _safe_email(value: str | None) -> str | None:
    if value is None:
        return None
    normalized = normalize_email_address(value)
    if not isinstance(normalized, str):
        raise ValueError("email must be a string")
    return normalized
