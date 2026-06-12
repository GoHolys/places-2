from typing import Annotated

import jwt
from fastapi import Depends, Header
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_session
from app.core.errors import ApiError
from app.core.security import TokenType, decode_token
from app.models import UserRole
from app.modules.auth.auth_schemas import MAX_JWT_LENGTH
from app.modules.auth.repository import AuthRepository

SessionDep = Annotated[AsyncSession, Depends(get_session)]


async def current_user_id(
    session: SessionDep,
    authorization: Annotated[str | None, Header()] = None,
):
    token = bearer_token_from_authorization(authorization)
    try:
        payload = decode_token(token)
    except jwt.PyJWTError as exc:
        raise ApiError(401, "invalid_token", "Access token is invalid or expired.") from exc
    if payload.token_type != TokenType.access:
        raise ApiError(401, "invalid_token", "Access token is required.")
    user = await AuthRepository(session).get_user_by_id(payload.sub)
    if user is None or user.deleted_at is not None:
        raise ApiError(401, "not_authenticated", "Authentication is required.")
    return user


async def optional_user(
    session: SessionDep,
    authorization: Annotated[str | None, Header()] = None,
):
    if not authorization:
        return None
    return await current_user_id(session, authorization)


async def admin_user(user=Depends(current_user_id)):
    if user.role != UserRole.admin.value:
        raise ApiError(403, "admin_required", "Admin access is required.")
    return user


def bearer_token_from_authorization(authorization: str | None) -> str:
    if not authorization or not authorization.startswith("Bearer "):
        raise ApiError(401, "not_authenticated", "Authentication is required.")
    token = authorization.removeprefix("Bearer ").strip()
    if len(token) < 32 or len(token) > MAX_JWT_LENGTH or any(
        character.isspace() for character in token
    ):
        raise ApiError(401, "invalid_token", "Access token is invalid or expired.")
    return token
