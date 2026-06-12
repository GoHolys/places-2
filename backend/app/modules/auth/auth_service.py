from datetime import UTC, datetime, timedelta
from hashlib import sha256
from typing import NoReturn

import jwt
from sqlalchemy.exc import IntegrityError

from app.core.config import get_settings
from app.core.errors import ApiError
from app.core.security import TokenType, create_token, decode_token, hash_password, verify_password
from app.models import User
from app.modules.auth.auth_schemas import LoginRequest, RegisterRequest, TokenResponse, UserResponse
from app.modules.auth.repository import AuthRepository


def token_hash(token: str) -> str:
    return sha256(token.encode("utf-8")).hexdigest()


def user_response(user: User) -> UserResponse:
    return UserResponse(
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        avatar_url=user.avatar_url,
        auth_provider=user.auth_provider,
        role=user.role,
    )


def user_can_be_upgraded_from_guest(user: object | None) -> bool:
    return user is not None and getattr(user, "auth_provider", None) == "guest"


class AuthService:
    def __init__(self, repository: AuthRepository) -> None:
        self.repository = repository

    async def register(
        self,
        request: RegisterRequest,
        current_user: User | None = None,
    ) -> TokenResponse:
        if current_user is not None:
            locked_user = await self.repository.get_user_by_id_for_update(current_user.id)
            if locked_user is None:
                raise ApiError(401, "not_authenticated", "Authentication is required.")
            if not user_can_be_upgraded_from_guest(locked_user):
                raise ApiError(409, "account_exists", "Current user already has an account.")
            existing = await self.repository.get_user_by_email(request.email)
            if existing:
                raise ApiError(409, "email_exists", "An account with this email already exists.")
            try:
                user = await self.repository.upgrade_guest_user(
                    user=locked_user,
                    email=request.email,
                    password_hash=hash_password(request.password),
                    display_name=request.display_name,
                )
            except IntegrityError as exc:
                await self._raise_email_exists_after_integrity_error(exc)
            await self.repository.revoke_user_refresh_tokens(user.id)
            response = await self.issue_tokens(user)
            await self.repository.session.commit()
            return response
        existing = await self.repository.get_user_by_email(request.email)
        if existing:
            raise ApiError(409, "email_exists", "An account with this email already exists.")
        try:
            user = await self.repository.create_user(
                email=request.email,
                password_hash=hash_password(request.password),
                display_name=request.display_name,
                auth_provider="email",
            )
        except IntegrityError as exc:
            await self._raise_email_exists_after_integrity_error(exc)
        response = await self.issue_tokens(user)
        await self.repository.session.commit()
        return response

    async def login(self, request: LoginRequest) -> TokenResponse:
        user = await self.repository.get_user_by_email(request.email)
        if user is None or user.password_hash is None:
            raise ApiError(401, "invalid_credentials", "Invalid email or password.")
        if not verify_password(request.password, user.password_hash):
            raise ApiError(401, "invalid_credentials", "Invalid email or password.")
        locked_user = await self.repository.get_user_by_id_for_update(user.id)
        if locked_user is None or locked_user.password_hash is None:
            raise ApiError(401, "invalid_credentials", "Invalid email or password.")
        response = await self.issue_tokens(locked_user)
        await self.repository.session.commit()
        return response

    async def create_guest(self) -> TokenResponse:
        user = await self.repository.create_user(
            email=None,
            password_hash=None,
            display_name=None,
            auth_provider="guest",
        )
        response = await self.issue_tokens(user)
        await self.repository.session.commit()
        return response

    async def refresh(self, refresh_token: str) -> TokenResponse:
        try:
            payload = decode_token(refresh_token)
        except jwt.PyJWTError as exc:
            raise ApiError(401, "invalid_token", "Refresh token is invalid or expired.") from exc
        if payload.token_type != TokenType.refresh:
            raise ApiError(401, "invalid_token", "Refresh token is required.")
        user = await self.repository.get_user_by_id_for_update(payload.sub)
        if user is None:
            raise ApiError(401, "invalid_token", "Refresh token is invalid or expired.")
        stored = await self.repository.get_refresh_token(token_hash(refresh_token))
        if stored is None:
            reused = await self.repository.get_any_refresh_token(token_hash(refresh_token))
            if reused is not None and reused.revoked_at is not None:
                await self.repository.revoke_user_refresh_tokens(reused.user_id)
            raise ApiError(401, "invalid_token", "Refresh token is invalid or expired.")
        if stored.user_id != user.id:
            raise ApiError(401, "invalid_token", "Refresh token is invalid or expired.")
        await self.repository.revoke_refresh_token(token_hash(refresh_token))
        response = await self.issue_tokens(user)
        await self.repository.session.commit()
        return response

    async def refresh_or_commit_reuse_revocation(self, refresh_token: str) -> TokenResponse:
        try:
            return await self.refresh(refresh_token)
        except ApiError as exc:
            if exc.code == "invalid_token":
                await self.repository.session.commit()
            raise

    async def logout(self, refresh_token: str) -> None:
        await self.repository.revoke_refresh_token(token_hash(refresh_token))
        await self.repository.session.commit()

    async def issue_tokens(self, user: User) -> TokenResponse:
        settings = get_settings()
        access = create_token(user.id, user.role, TokenType.access)
        refresh = create_token(user.id, user.role, TokenType.refresh)
        expires_at = datetime.now(UTC) + timedelta(days=settings.refresh_token_expire_days)
        await self.repository.store_refresh_token(
            user_id=user.id,
            token_hash=token_hash(refresh),
            expires_at=expires_at,
        )
        return TokenResponse(access_token=access, refresh_token=refresh, user=user_response(user))

    async def _raise_email_exists_after_integrity_error(self, exc: IntegrityError) -> NoReturn:
        await self.repository.session.rollback()
        raise ApiError(
            409,
            "email_exists",
            "An account with this email already exists.",
        ) from exc
