from hashlib import sha256
from types import SimpleNamespace
from uuid import uuid4

import pytest
from pydantic import ValidationError
from redis.exceptions import RedisError

from app.core.errors import ApiError
from app.modules.common import bearer_token_from_authorization
from app.modules.auth.auth_router import auth_rate_limit_key, enforce_auth_rate_limit
from app.modules.auth.auth_schemas import (
    MAX_JWT_LENGTH,
    LoginRequest,
    LogoutRequest,
    RefreshRequest,
    RegisterRequest,
    UserResponse,
)
from app.modules.auth.auth_service import user_can_be_upgraded_from_guest
from app.modules.schema_validation import normalize_email_address


def test_register_request_normalizes_email_and_display_name() -> None:
    request = RegisterRequest(
        email="  TRAVELER@EXAMPLE.COM  ",
        password="correct horse battery staple",
        display_name="  Traveler  ",
    )

    assert request.email == "traveler@example.com"
    assert request.display_name == "Traveler"


def test_shared_email_normalization_rejects_invalid_addresses() -> None:
    assert normalize_email_address("  TRAVELER@EXAMPLE.COM  ") == "traveler@example.com"

    with pytest.raises(ValueError):
        normalize_email_address("not-an-email")


def test_register_request_converts_blank_display_name_to_none() -> None:
    request = RegisterRequest(
        email="traveler@example.com",
        password="correct horse battery staple",
        display_name="   ",
    )

    assert request.display_name is None


def test_register_request_rejects_overlong_display_name() -> None:
    with pytest.raises(ValidationError):
        RegisterRequest(
            email="traveler@example.com",
            password="correct horse battery staple",
            display_name="A" * 121,
        )


def test_auth_request_schemas_reject_unknown_fields() -> None:
    with pytest.raises(ValidationError):
        RegisterRequest(
            email="traveler@example.com",
            password="correct horse battery staple",
            role="admin",
        )

    with pytest.raises(ValidationError):
        LoginRequest(email="traveler@example.com", password="password", remember=True)

    with pytest.raises(ValidationError):
        RefreshRequest(refresh_token="a" * 32, device_id="client")


def test_user_response_rejects_overlong_display_name() -> None:
    with pytest.raises(ValidationError):
        UserResponse(
            id=uuid4(),
            email="traveler@example.com",
            display_name="A" * 121,
            avatar_url=None,
            auth_provider="email",
            role="user",
        )


def test_user_response_rejects_unsafe_avatar_url() -> None:
    for avatar_url in (
        "javascript:alert(1)",
        "https://user:password@example.com/avatar.png",
        "http://localhost/avatar.png",
        "https://192.168.1.10/avatar.png",
        "https://[::1]/avatar.png",
        "https://bad_host/avatar.png",
    ):
        with pytest.raises(ValidationError):
            UserResponse(
                id=uuid4(),
                email="traveler@example.com",
                display_name="Traveler",
                avatar_url=avatar_url,
                auth_provider="email",
                role="user",
            )


def test_login_request_normalizes_email() -> None:
    request = LoginRequest(email="  TRAVELER@EXAMPLE.COM  ", password="password")

    assert request.email == "traveler@example.com"


def test_login_request_rejects_invalid_email() -> None:
    with pytest.raises(ValidationError):
        LoginRequest(email="not-an-email", password="password")


def test_only_guest_users_can_be_upgraded_during_registration() -> None:
    assert user_can_be_upgraded_from_guest(SimpleNamespace(auth_provider="guest"))
    assert not user_can_be_upgraded_from_guest(SimpleNamespace(auth_provider="email"))
    assert not user_can_be_upgraded_from_guest(None)


def test_user_response_rejects_unknown_roles() -> None:
    with pytest.raises(ValidationError):
        UserResponse(
            id=uuid4(),
            email="traveler@example.com",
            display_name=None,
            avatar_url=None,
            auth_provider="email",
            role="owner",
        )


def test_refresh_token_requests_trim_and_bound_token_values() -> None:
    token = "a" * 32

    assert RefreshRequest(refresh_token=f" {token} ").refresh_token == token
    assert LogoutRequest(refresh_token=f" {token} ").refresh_token == token

    with pytest.raises(ValidationError):
        RefreshRequest(refresh_token="a" * 31)

    with pytest.raises(ValidationError):
        RefreshRequest(refresh_token="a" * (MAX_JWT_LENGTH + 1))

    with pytest.raises(ValidationError):
        RefreshRequest(refresh_token=f"{token}\n{token}")


def test_auth_rate_limit_key_hashes_normalized_subject() -> None:
    ip_hash = sha256("198.51.100.10".encode("utf-8")).hexdigest()[:16]
    subject_hash = sha256("traveler@example.com".encode("utf-8")).hexdigest()[:16]

    key = auth_rate_limit_key(
        action="login",
        ip_address="198.51.100.10",
        subject=" Traveler@Example.COM ",
    )
    same_email_key = auth_rate_limit_key(
        action="login",
        ip_address="198.51.100.10",
        subject=" traveler@example.com ",
    )

    assert key == same_email_key
    assert "198.51.100.10" not in key
    assert "traveler@example.com" not in key
    assert key == f"auth:login:{ip_hash}:{subject_hash}"


def test_auth_rate_limit_key_hashes_refresh_tokens_case_sensitively() -> None:
    token = "A" * 32
    lower_token = "a" * 32
    ip_hash = sha256("198.51.100.10".encode("utf-8")).hexdigest()[:16]
    token_hash = sha256(token.encode("utf-8")).hexdigest()[:16]

    key = auth_rate_limit_key(
        action="refresh",
        ip_address="198.51.100.10",
        subject=f" {token} ",
        case_sensitive_subject=True,
    )
    different_case_key = auth_rate_limit_key(
        action="refresh",
        ip_address="198.51.100.10",
        subject=lower_token,
        case_sensitive_subject=True,
    )
    default_casefold_key = auth_rate_limit_key(
        action="refresh",
        ip_address="198.51.100.10",
        subject=lower_token,
    )

    assert key != different_case_key
    assert key != default_casefold_key
    assert "198.51.100.10" not in key
    assert token not in key
    assert lower_token not in key
    assert key == f"auth:refresh:{ip_hash}:{token_hash}"


def test_bearer_access_token_headers_are_trimmed_and_bounded() -> None:
    token = "a" * 32

    assert bearer_token_from_authorization(f"Bearer  {token}  ") == token

    with pytest.raises(ApiError) as missing_exc_info:
        bearer_token_from_authorization(None)
    assert missing_exc_info.value.code == "not_authenticated"

    with pytest.raises(ApiError) as scheme_exc_info:
        bearer_token_from_authorization(f"Basic {token}")
    assert scheme_exc_info.value.code == "not_authenticated"

    for value in (
        "Bearer a",
        f"Bearer {'a' * (MAX_JWT_LENGTH + 1)}",
        f"Bearer {token} {token}",
        f"Bearer {token}\n{token}",
    ):
        with pytest.raises(ApiError) as exc_info:
            bearer_token_from_authorization(value)
        assert exc_info.value.code == "invalid_token"


async def test_auth_rate_limit_fails_closed_when_redis_is_unavailable() -> None:
    request = SimpleNamespace(
        headers={},
        client=SimpleNamespace(host="198.51.100.10"),
    )

    with pytest.raises(ApiError) as exc_info:
        await enforce_auth_rate_limit(
            FailingRedis(),
            request,
            action="refresh",
            subject="a" * 32,
            limit=1,
            window_seconds=60,
            case_sensitive_subject=True,
        )

    assert exc_info.value.status_code == 429
    assert exc_info.value.code == "auth_rate_limit_exceeded"


class FailingRedis:
    async def eval(
        self,
        script: str,
        numkeys: int,
        key: str,
        limit: int,
        window_seconds: int,
    ) -> list[int]:
        raise RedisError("down")
