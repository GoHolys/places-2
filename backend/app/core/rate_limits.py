from collections.abc import Awaitable, Callable
from hashlib import sha256
from ipaddress import ip_address

import structlog
from fastapi import Request, Response
from fastapi.responses import JSONResponse
from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.core.config import get_settings
from app.core.errors import ErrorResponse
from app.core.logging import safe_log_error

logger = structlog.get_logger(__name__)
MAX_RATE_LIMIT_CLIENT_IDENTIFIER_LENGTH = 45
UNKNOWN_CLIENT_IDENTIFIER = "unknown"
RATE_LIMIT_RESERVATION_SCRIPT = """
local raw_value = redis.call("GET", KEYS[1])
local current = tonumber(raw_value or "0")
if raw_value ~= false and current == nil then
  redis.call("DEL", KEYS[1])
  current = 0
end
if current < 0 then
  redis.call("DEL", KEYS[1])
  current = 0
end
local limit = tonumber(ARGV[1])
local ttl = redis.call("TTL", KEYS[1])
if current >= limit then
  if ttl < 0 then
    redis.call("EXPIRE", KEYS[1], ARGV[2])
  end
  return {0, current}
end
local count = redis.call("INCR", KEYS[1])
if count == 1 or ttl < 0 then
  redis.call("EXPIRE", KEYS[1], ARGV[2])
end
return {1, count}
"""


async def check_rate_limit(
    redis: Redis,
    key: str,
    limit: int,
    window_seconds: int,
    *,
    fail_open: bool = True,
) -> bool:
    settings = get_settings()
    redis_key = f"{settings.rate_limit_redis_prefix}:rate:{key}"
    try:
        return rate_limit_reservation_allowed(
            await redis.eval(
                RATE_LIMIT_RESERVATION_SCRIPT,
                1,
                redis_key,
                limit,
                window_seconds,
            )
        )
    except (RedisError, ValueError) as exc:
        logger.warning(
            "rate_limit_redis_unavailable",
            key=redis_key,
            error=safe_log_error(exc),
            error_type=type(exc).__name__,
        )
        return fail_open


async def rate_limit_middleware(
    request: Request,
    call_next: Callable[[Request], Awaitable[Response]],
) -> Response:
    if request.url.path in {"/health", "/ready"}:
        return await call_next(request)
    redis = request.app.state.redis
    settings = get_settings()
    client = client_ip(request, trust_forwarded_for=settings.trust_forwarded_for)
    allowed = await check_rate_limit(
        redis,
        global_rate_limit_key(client),
        limit=300,
        window_seconds=60,
    )
    if not allowed:
        return JSONResponse(
            status_code=429,
            content=ErrorResponse(
                code="rate_limit_exceeded",
                message="Too many requests. Try again shortly.",
            ).model_dump(),
        )
    return await call_next(request)


def client_ip(request: Request, *, trust_forwarded_for: bool) -> str:
    forwarded_for = request.headers.get("x-forwarded-for")
    if trust_forwarded_for and forwarded_for:
        forwarded_client = first_forwarded_client(forwarded_for)
        if forwarded_client:
            return forwarded_client
    if request.client is None:
        return UNKNOWN_CLIENT_IDENTIFIER
    return safe_client_identifier(request.client.host) or UNKNOWN_CLIENT_IDENTIFIER


def first_forwarded_client(forwarded_for: str) -> str | None:
    for part in forwarded_for.split(","):
        candidate = safe_client_identifier(part)
        if candidate:
            return candidate
    return None


def safe_client_identifier(value: object) -> str | None:
    if not isinstance(value, str):
        return None
    candidate = value.strip()
    if not candidate or len(candidate) > MAX_RATE_LIMIT_CLIENT_IDENTIFIER_LENGTH:
        return None
    if any(character.isspace() for character in candidate):
        return None
    if "%" in candidate:
        return None
    try:
        return ip_address(candidate).compressed
    except ValueError:
        return None


def global_rate_limit_key(client_identifier: str) -> str:
    client_hash = sha256(client_identifier.encode("utf-8")).hexdigest()[:20]
    return f"global:{client_hash}"


def rate_limit_reservation_allowed(result: object) -> bool:
    if not isinstance(result, list | tuple) or len(result) != 2:
        raise ValueError("Redis rate limit reservation returned an invalid result.")
    return redis_count_value(result[0]) == 1


def redis_count_value(value: object) -> int:
    try:
        count = int(value or 0)
    except (TypeError, ValueError):
        return 0
    return count if count > 0 else 0
