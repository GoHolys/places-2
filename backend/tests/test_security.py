from types import SimpleNamespace
from uuid import uuid4

import jwt
import pytest
from redis.exceptions import RedisError
from starlette.requests import Request

from app.core.config import get_settings
from app.core.errors import (
    ApiError,
    ErrorResponse,
    http_error_response,
    internal_error_response,
    validation_error_response,
)
from app.core.rate_limits import (
    RATE_LIMIT_RESERVATION_SCRIPT,
    check_rate_limit,
    client_ip,
    first_forwarded_client,
    global_rate_limit_key,
    rate_limit_reservation_allowed,
    redis_count_value,
    safe_client_identifier,
)
from app.core.request_limits import (
    MAX_API_REQUEST_BODY_BYTES,
    read_limited_request_body,
    replay_request_body,
    request_body_too_large,
    request_body_too_large_response,
)
from app.core.security import TokenType, create_token, decode_token, hash_password, verify_password
from app.modules.admin import admin_router
from app.modules.auth.auth_service import token_hash
from app.modules.discovery import discovery_router
from app.modules.discovery.discovery_schemas import DiscoveryNearbyRequest


def test_verify_password_accepts_valid_hash() -> None:
    password_hash = hash_password("correct horse battery staple")  # noqa: S106

    assert verify_password("correct horse battery staple", password_hash)  # noqa: S106
    assert password_hash.startswith("$argon2")
    assert " " not in password_hash


def test_verify_password_rejects_invalid_and_malformed_hashes() -> None:
    password_hash = hash_password("correct horse battery staple")  # noqa: S106

    assert not verify_password("wrong password", password_hash)  # noqa: S106
    assert not verify_password("anything", "not-an-argon2-hash")  # noqa: S106


def test_create_token_includes_unique_jti() -> None:
    user_id = uuid4()

    assert create_token(user_id, "user", TokenType.refresh) != create_token(
        user_id,
        "user",
        TokenType.refresh,
    )


def test_refresh_token_hash_is_stable_lowercase_sha256_hex() -> None:
    raw_token = create_token(uuid4(), "user", TokenType.refresh)

    first_hash = token_hash(raw_token)

    assert first_hash == token_hash(raw_token)
    assert len(first_hash) == 64
    assert first_hash == first_hash.lower()
    assert all(character in "0123456789abcdef" for character in first_hash)
    assert raw_token not in first_hash


def test_decode_token_rejects_signed_payload_with_invalid_schema() -> None:
    settings = get_settings()
    token = jwt.encode(
        {
            "sub": "not-a-uuid",
            "role": "user",
            "token_type": "access",
            "iss": settings.jwt_issuer,
            "exp": 4_102_444_800,
        },
        settings.jwt_secret_key.get_secret_value(),
        algorithm="HS256",
    )

    with pytest.raises(jwt.InvalidTokenError):
        decode_token(token)


def test_decode_token_rejects_signed_payload_with_invalid_role() -> None:
    settings = get_settings()
    token = jwt.encode(
        {
            "sub": str(uuid4()),
            "role": "owner",
            "token_type": "access",
            "iss": settings.jwt_issuer,
            "exp": 4_102_444_800,
            "iat": 1,
            "jti": str(uuid4()),
        },
        settings.jwt_secret_key.get_secret_value(),
        algorithm="HS256",
    )

    with pytest.raises(jwt.InvalidTokenError):
        decode_token(token)


def test_decode_token_rejects_signed_payload_without_required_jti() -> None:
    settings = get_settings()
    token = jwt.encode(
        {
            "sub": str(uuid4()),
            "role": "user",
            "token_type": "access",
            "iss": settings.jwt_issuer,
            "exp": 4_102_444_800,
            "iat": 1,
        },
        settings.jwt_secret_key.get_secret_value(),
        algorithm="HS256",
    )

    with pytest.raises(jwt.InvalidTokenError):
        decode_token(token)


def test_client_ip_ignores_forwarded_header_by_default() -> None:
    request = SimpleNamespace(
        headers={"x-forwarded-for": "203.0.113.10"},
        client=SimpleNamespace(host="198.51.100.20"),
    )

    assert client_ip(request, trust_forwarded_for=False) == "198.51.100.20"


def test_client_ip_uses_forwarded_header_when_trusted() -> None:
    request = SimpleNamespace(
        headers={"x-forwarded-for": "203.0.113.10, 198.51.100.20"},
        client=SimpleNamespace(host="198.51.100.20"),
    )

    assert client_ip(request, trust_forwarded_for=True) == "203.0.113.10"


def test_client_ip_ignores_blank_forwarded_values() -> None:
    request = SimpleNamespace(
        headers={"x-forwarded-for": " , 203.0.113.10"},
        client=SimpleNamespace(host="198.51.100.20"),
    )

    assert first_forwarded_client(" , 203.0.113.10") == "203.0.113.10"
    assert client_ip(request, trust_forwarded_for=True) == "203.0.113.10"


def test_client_ip_ignores_unsafe_forwarded_values() -> None:
    request = SimpleNamespace(
        headers={"x-forwarded-for": "203.0.113.10 bad, 198.51.100.20"},
        client=SimpleNamespace(host="198.51.100.30"),
    )

    assert first_forwarded_client("203.0.113.10 bad, 198.51.100.20") == "198.51.100.20"
    assert client_ip(request, trust_forwarded_for=True) == "198.51.100.20"


def test_client_ip_rejects_non_ip_forwarded_values() -> None:
    request = SimpleNamespace(
        headers={"x-forwarded-for": "api.example.com, 198.51.100.20"},
        client=SimpleNamespace(host="198.51.100.30"),
    )

    assert first_forwarded_client("api.example.com, 198.51.100.20") == "198.51.100.20"
    assert client_ip(request, trust_forwarded_for=True) == "198.51.100.20"


def test_client_ip_falls_back_for_unsafe_direct_client_value() -> None:
    request = SimpleNamespace(headers={}, client=SimpleNamespace(host="a" * 46))

    assert client_ip(request, trust_forwarded_for=False) == "unknown"


def test_safe_client_identifier_bounds_rate_limit_key_values() -> None:
    assert safe_client_identifier("  203.0.113.10  ") == "203.0.113.10"
    assert safe_client_identifier("2001:0db8:0000:0000:0000:0000:0000:0001") == "2001:db8::1"
    assert safe_client_identifier("203.0.113.10 bad") is None
    assert safe_client_identifier("api.example.com") is None
    assert safe_client_identifier("fe80::1%eth0") is None
    assert safe_client_identifier("a" * 46) is None
    assert safe_client_identifier(None) is None


def test_discovery_rate_limit_actor_prefers_user_then_session_then_ip() -> None:
    assert (
        discovery_router.discovery_rate_limit_actor(
            user_id="user-1",
            anonymous_session_id="session-1",
            ip_address="203.0.113.10",
        )
        == "user:user-1"
    )
    assert (
        discovery_router.discovery_rate_limit_actor(
            user_id=None,
            anonymous_session_id="session-1",
            ip_address="203.0.113.10",
        )
        == "session:session-1"
    )
    assert (
        discovery_router.discovery_rate_limit_actor(
            user_id=None,
            anonymous_session_id=None,
            ip_address="203.0.113.10",
        )
        == "ip:203.0.113.10"
    )


def test_discovery_rate_limit_key_hashes_actor_identity() -> None:
    key = discovery_router.discovery_rate_limit_key("session:session-123")

    assert key.startswith("discovery_rate:")
    assert "session-123" not in key


def test_global_rate_limit_key_hashes_client_identifier() -> None:
    key = global_rate_limit_key("203.0.113.10")

    assert key.startswith("global:")
    assert "203.0.113.10" not in key
    assert key == global_rate_limit_key("203.0.113.10")
    assert key != global_rate_limit_key("203.0.113.11")


async def test_discovery_rate_limit_fails_closed_when_redis_is_unavailable() -> None:
    request = SimpleNamespace(
        headers={},
        client=SimpleNamespace(host="203.0.113.10"),
    )

    with pytest.raises(ApiError) as exc_info:
        await discovery_router.enforce_discovery_rate_limit(
            FailingRedis(),
            request,
            user=None,
            request=DiscoveryNearbyRequest(
                latitude=32.0853,
                longitude=34.7818,
                anonymous_session_id="session-123",
            ),
        )

    assert exc_info.value.status_code == 429
    assert exc_info.value.code == "discovery_rate_limit_exceeded"


async def test_check_rate_limit_fails_open_by_default() -> None:
    assert await check_rate_limit(
        FailingRedis(),
        key="client",
        limit=1,
        window_seconds=60,
    )


async def test_check_rate_limit_can_fail_closed_for_sensitive_route_limits() -> None:
    assert not await check_rate_limit(
        FailingRedis(),
        key="event:anonymous:impression:place",
        limit=1,
        window_seconds=60,
        fail_open=False,
    )


def test_rate_limit_reservation_result_requires_valid_redis_shape() -> None:
    assert rate_limit_reservation_allowed([1, "3"])
    assert not rate_limit_reservation_allowed([0, "3"])
    assert redis_count_value("not-a-count") == 0
    with pytest.raises(ValueError):
        rate_limit_reservation_allowed("bad")


def test_rate_limit_reservation_script_repairs_corrupted_counters() -> None:
    assert 'redis.call("DEL", KEYS[1])' in RATE_LIMIT_RESERVATION_SCRIPT
    assert 'redis.call("TTL", KEYS[1])' in RATE_LIMIT_RESERVATION_SCRIPT


def test_admin_audit_client_ip_ignores_blank_forwarded_values(monkeypatch) -> None:
    monkeypatch.setattr(
        admin_router,
        "get_settings",
        lambda: SimpleNamespace(trust_forwarded_for=True),
    )
    request = SimpleNamespace(
        headers={"x-forwarded-for": " , 203.0.113.10"},
        client=SimpleNamespace(host="198.51.100.20"),
    )

    assert admin_router.client_ip(request) == "203.0.113.10"


def test_admin_audit_client_ip_rejects_non_ip_direct_host(monkeypatch) -> None:
    monkeypatch.setattr(
        admin_router,
        "get_settings",
        lambda: SimpleNamespace(trust_forwarded_for=False),
    )
    request = SimpleNamespace(headers={}, client=SimpleNamespace(host="testclient"))

    assert admin_router.client_ip(request) is None


def test_validation_errors_use_stable_error_envelope() -> None:
    response = validation_error_response()

    assert response.status_code == 422
    assert response.body == b'{"code":"validation_error","message":"Request validation failed."}'


def test_unhandled_errors_use_stable_error_envelope() -> None:
    response = internal_error_response()

    assert response.status_code == 500
    assert response.body == b'{"code":"internal_server_error","message":"Internal server error."}'


def test_framework_http_errors_use_stable_error_envelopes() -> None:
    not_found = http_error_response(404)
    method_not_allowed = http_error_response(405)
    unknown = http_error_response(418)

    assert not_found.status_code == 404
    assert not_found.body == b'{"code":"not_found","message":"Resource was not found."}'
    assert method_not_allowed.status_code == 405
    assert method_not_allowed.body == (
        b'{"code":"method_not_allowed","message":"Method is not allowed."}'
    )
    assert unknown.status_code == 418
    assert unknown.body == b'{"code":"http_error","message":"Request failed."}'


def test_api_error_string_contains_public_message() -> None:
    error = ApiError(503, "provider_unavailable", "Provider request failed.")

    assert str(error) == "Provider request failed."


def test_api_error_public_fields_are_sanitized_and_bounded() -> None:
    error = ApiError(500, "Bad Code!", f" {'x' * 400} ")
    multiline = ApiError(
        422,
        "invalid_language_code",
        "  Language\n code\x00must\tbe supported.  ",
    )
    blank = ApiError(422, "validation_error", "\n\t\x00")

    assert error.code == "api_error"
    assert len(error.message) == 300
    ErrorResponse(code=error.code, message=error.message)
    assert multiline.message == "Language code must be supported."
    assert str(multiline) == "Language code must be supported."
    assert blank.message == "Request failed."


def test_api_error_status_codes_are_bounded_to_http_errors() -> None:
    assert ApiError(429, "rate_limited", "Too many requests.").status_code == 429
    assert ApiError(200, "ok", "Not an error.").status_code == 500
    assert ApiError(600, "bad_status", "Bad status.").status_code == 500
    assert ApiError(True, "bad_status", "Bad status.").status_code == 500


def test_request_body_limit_uses_declared_content_length() -> None:
    assert not request_body_too_large(str(MAX_API_REQUEST_BODY_BYTES))
    assert request_body_too_large(str(MAX_API_REQUEST_BODY_BYTES + 1))
    assert not request_body_too_large("not-a-number")


def test_request_body_too_large_response_uses_public_error_envelope() -> None:
    response = request_body_too_large_response()

    assert response.status_code == 413
    assert response.body == (
        b'{"code":"request_body_too_large","message":"Request body is too large."}'
    )


async def test_read_limited_request_body_rejects_chunked_oversized_body() -> None:
    request = request_from_messages(
        [
            {"type": "http.request", "body": b"a" * MAX_API_REQUEST_BODY_BYTES, "more_body": True},
            {"type": "http.request", "body": b"b", "more_body": False},
        ]
    )

    assert await read_limited_request_body(request) is None


async def test_read_limited_request_body_rejects_disconnected_partial_body() -> None:
    request = request_from_messages(
        [
            {"type": "http.request", "body": b'{"partial":', "more_body": True},
            {"type": "http.disconnect"},
        ]
    )

    assert await read_limited_request_body(request) is None


async def test_replay_request_body_preserves_limited_body_for_route_parsing() -> None:
    request = request_from_messages(
        [{"type": "http.request", "body": b'{"ok":true}', "more_body": False}]
    )
    body = await read_limited_request_body(request)

    assert body == b'{"ok":true}'
    assert body is not None
    replayed = replay_request_body(request, body)
    assert await replayed.body() == b'{"ok":true}'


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


def request_from_messages(messages: list[dict[str, object]]) -> Request:
    pending = list(messages)

    async def receive() -> dict[str, object]:
        if pending:
            return pending.pop(0)
        return {"type": "http.request", "body": b"", "more_body": False}

    return Request(
        {
            "type": "http",
            "method": "POST",
            "path": "/test",
            "headers": [],
        },
        receive,
    )
