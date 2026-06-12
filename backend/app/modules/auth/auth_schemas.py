from typing import Literal
from uuid import UUID

from pydantic import EmailStr, Field, field_validator

from app.modules.schema_validation import (
    MAX_DISPLAY_NAME_LENGTH,
    MAX_EMAIL_LENGTH,
    MAX_HTTP_URL_LENGTH,
    StrictModel,
    normalize_email_address,
    normalize_display_name as normalize_user_display_name,
    normalize_public_http_url,
    strip_required_string,
)

MAX_JWT_LENGTH = 4096


class UserResponse(StrictModel):
    id: UUID
    email: EmailStr | None = Field(max_length=MAX_EMAIL_LENGTH)
    display_name: str | None = Field(max_length=MAX_DISPLAY_NAME_LENGTH)
    avatar_url: str | None = Field(max_length=MAX_HTTP_URL_LENGTH)
    auth_provider: Literal["email", "guest", "deleted"]
    role: Literal["user", "admin"]

    @field_validator("email", mode="before")
    @classmethod
    def normalize_response_email(cls, value: object) -> object:
        return normalize_email_address(value)

    @field_validator("display_name", mode="before")
    @classmethod
    def normalize_response_display_name(cls, value: object) -> object | None:
        return normalize_user_display_name(value)

    @field_validator("avatar_url", mode="before")
    @classmethod
    def normalize_avatar_url(cls, value: object) -> object | None:
        return normalize_public_http_url(value, field_name="avatar_url")


class RegisterRequest(StrictModel):
    email: EmailStr = Field(max_length=MAX_EMAIL_LENGTH)
    password: str = Field(min_length=12, max_length=128)
    display_name: str | None = Field(default=None, max_length=MAX_DISPLAY_NAME_LENGTH)

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value: object) -> object:
        return normalize_email_address(value)

    @field_validator("display_name", mode="before")
    @classmethod
    def normalize_display_name(cls, value: object) -> object | None:
        return normalize_user_display_name(value)


class LoginRequest(StrictModel):
    email: EmailStr = Field(max_length=MAX_EMAIL_LENGTH)
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value: object) -> object:
        return normalize_email_address(value)


class RefreshTokenRequest(StrictModel):
    refresh_token: str = Field(min_length=32, max_length=MAX_JWT_LENGTH)

    @field_validator("refresh_token", mode="before")
    @classmethod
    def normalize_refresh_token(cls, value: object) -> object:
        normalized = strip_required_string(value, field_name="refresh_token")
        if isinstance(normalized, str) and any(character.isspace() for character in normalized):
            raise ValueError("refresh_token must not include whitespace")
        return normalized


class RefreshRequest(RefreshTokenRequest):
    pass


class LogoutRequest(RefreshTokenRequest):
    pass


class TokenResponse(StrictModel):
    access_token: str = Field(min_length=32, max_length=MAX_JWT_LENGTH)
    refresh_token: str = Field(min_length=32, max_length=MAX_JWT_LENGTH)
    token_type: Literal["bearer"] = "bearer"
    user: UserResponse
