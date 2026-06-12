from datetime import UTC, datetime, timedelta
from enum import StrEnum
from typing import Literal
from uuid import UUID, uuid4

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import Argon2Error
from pydantic import ValidationError

from app.core.config import get_settings
from app.modules.schema_validation import StrictModel


class TokenType(StrEnum):
    access = "access"
    refresh = "refresh"


class TokenPayload(StrictModel):
    sub: UUID
    role: Literal["user", "admin"]
    token_type: TokenType
    exp: int
    iat: int
    iss: str
    jti: UUID


password_hasher = PasswordHasher()


def hash_password(password: str) -> str:
    return password_hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return password_hasher.verify(password_hash, password)
    except Argon2Error:
        return False


def create_token(user_id: UUID, role: str, token_type: TokenType) -> str:
    settings = get_settings()
    now = datetime.now(UTC)
    if token_type is TokenType.access:
        expires_at = now + timedelta(minutes=settings.access_token_expire_minutes)
    else:
        expires_at = now + timedelta(days=settings.refresh_token_expire_days)
    payload = {
        "sub": str(user_id),
        "role": role,
        "token_type": token_type.value,
        "iss": settings.jwt_issuer,
        "exp": int(expires_at.timestamp()),
        "iat": int(now.timestamp()),
        "jti": str(uuid4()),
    }
    return jwt.encode(payload, settings.jwt_secret_key.get_secret_value(), algorithm="HS256")


def decode_token(token: str) -> TokenPayload:
    settings = get_settings()
    payload = jwt.decode(
        token,
        settings.jwt_secret_key.get_secret_value(),
        algorithms=["HS256"],
        issuer=settings.jwt_issuer,
    )
    try:
        return TokenPayload.model_validate(payload)
    except ValidationError as exc:
        raise jwt.InvalidTokenError("Token payload is invalid.") from exc
