import re
from datetime import UTC, datetime

import structlog
from redis.exceptions import RedisError

from app.core.errors import ApiError
from app.core.logging import safe_log_error
from app.core.redis import redis_client

logger = structlog.get_logger(__name__)

MAX_PROVIDER_METRIC_LABEL_LENGTH = 80
PROVIDER_METRIC_TTL_SECONDS = 60 * 60 * 48
PROVIDER_METRIC_LABEL_PATTERN = re.compile(r"^[A-Za-z0-9_-]+$")
UNKNOWN_PROVIDER_METRIC_LABEL = "unknown"
UNKNOWN_PROVIDER_STATUS_LABEL = "000"
PROVIDER_BUDGET_RESERVATION_SCRIPT = """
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
local daily_limit = tonumber(ARGV[1])
local ttl = redis.call("TTL", KEYS[1])
if current >= daily_limit then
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
PROVIDER_BUDGET_COUNT_SCRIPT = """
local raw_value = redis.call("GET", KEYS[1])
if raw_value == false then
  return 0
end
local current = tonumber(raw_value)
if current == nil then
  redis.call("DEL", KEYS[1])
  return 0
end
if current < 0 then
  redis.call("DEL", KEYS[1])
  return 0
end
local ttl = redis.call("TTL", KEYS[1])
if ttl < 0 then
  redis.call("EXPIRE", KEYS[1], ARGV[1])
end
return current
"""
PROVIDER_METRIC_INCREMENT_SCRIPT = """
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
local ttl = redis.call("TTL", KEYS[1])
local count = redis.call("INCR", KEYS[1])
if count == 1 or ttl < 0 then
  redis.call("EXPIRE", KEYS[1], ARGV[1])
end
return count
"""


async def reserve_provider_call_budget(provider: str, daily_limit: int | None) -> None:
    if daily_limit is None:
        return
    provider_label = provider_metric_label(provider)
    key = provider_daily_budget_key(provider)
    try:
        reserved, count = provider_budget_reservation_result(
            await redis_client.eval(
                PROVIDER_BUDGET_RESERVATION_SCRIPT,
                1,
                key,
                daily_limit,
                PROVIDER_METRIC_TTL_SECONDS,
            )
        )
    except (RedisError, ValueError) as exc:
        logger.warning(
            "provider_budget_check_failed",
            provider=provider_label,
            error=safe_log_error(exc),
            error_type=type(exc).__name__,
        )
        raise ApiError(
            503,
            "provider_budget_unavailable",
            "Provider daily call budget could not be checked.",
        ) from exc
    if not reserved:
        logger.warning(
            "provider_daily_call_limit_exceeded",
            provider=provider_label,
            daily_limit=daily_limit,
            reserved_calls=count,
        )
        raise ApiError(
            503,
            "provider_daily_limit_exceeded",
            "Provider daily call limit has been reached.",
        )


async def provider_budget_count_today(provider: str) -> int | None:
    provider_label = provider_metric_label(provider)
    try:
        return provider_budget_count_result(
            await redis_client.eval(
                PROVIDER_BUDGET_COUNT_SCRIPT,
                1,
                provider_daily_budget_key(provider),
                PROVIDER_METRIC_TTL_SECONDS,
            )
        )
    except (RedisError, ValueError) as exc:
        logger.warning(
            "provider_budget_count_failed",
            provider=provider_label,
            error=safe_log_error(exc),
            error_type=type(exc).__name__,
        )
        return None


async def record_provider_call(provider: str, endpoint: str, status_code: int) -> None:
    provider_label = provider_metric_label(provider)
    endpoint_label = provider_metric_label(endpoint)
    status_label = provider_status_label(status_code)
    day = datetime.now(UTC).strftime("%Y%m%d")
    key = f"provider_metrics:{provider_label}:{endpoint_label}:{day}:{status_label}"
    try:
        await redis_client.eval(
            PROVIDER_METRIC_INCREMENT_SCRIPT,
            1,
            key,
            PROVIDER_METRIC_TTL_SECONDS,
        )
    except RedisError as exc:
        logger.warning(
            "provider_metrics_record_failed",
            key=key,
            error=safe_log_error(exc),
            error_type=type(exc).__name__,
        )
        return


async def provider_call_count_today(provider: str) -> int:
    provider_label = provider_metric_label(provider)
    day = datetime.now(UTC).strftime("%Y%m%d")
    try:
        keys = [
            key
            async for key in redis_client.scan_iter(
                match=f"provider_metrics:{provider_label}:*:{day}:*",
                count=100,
            )
        ]
        if not keys:
            return 0
        values = await redis_client.mget(keys)
        return sum(redis_count_value(value) for value in values)
    except RedisError as exc:
        logger.warning(
            "provider_metrics_count_failed",
            provider=provider_label,
            error=safe_log_error(exc),
            error_type=type(exc).__name__,
        )
        return 0


def redis_count_value(value: object) -> int:
    try:
        count = int(value or 0)
    except (TypeError, ValueError):
        return 0
    return count if count > 0 else 0


def provider_budget_reservation_result(result: object) -> tuple[bool, int]:
    if not isinstance(result, list | tuple) or len(result) != 2:
        raise ValueError("Redis budget reservation returned an invalid result.")
    reserved = redis_count_value(result[0]) == 1
    count = redis_count_value(result[1])
    return reserved, count


def provider_budget_count_result(result: object) -> int:
    try:
        count = int(result)
    except (TypeError, ValueError) as exc:
        raise ValueError("Redis budget count returned an invalid result.") from exc
    if count < 0:
        raise ValueError("Redis budget count returned a negative result.")
    return count


def provider_metric_label(value: object) -> str:
    if not isinstance(value, str):
        return UNKNOWN_PROVIDER_METRIC_LABEL
    normalized = value.strip()
    if (
        not normalized
        or len(normalized) > MAX_PROVIDER_METRIC_LABEL_LENGTH
        or PROVIDER_METRIC_LABEL_PATTERN.fullmatch(normalized) is None
    ):
        return UNKNOWN_PROVIDER_METRIC_LABEL
    return normalized


def provider_status_label(value: object) -> str:
    if isinstance(value, bool):
        return UNKNOWN_PROVIDER_STATUS_LABEL
    try:
        status_code = int(value)
    except (TypeError, ValueError):
        return UNKNOWN_PROVIDER_STATUS_LABEL
    if status_code < 100 or status_code > 599:
        return UNKNOWN_PROVIDER_STATUS_LABEL
    return str(status_code)


def provider_daily_budget_key(provider: str, day: str | None = None) -> str:
    provider_label = provider_metric_label(provider)
    metric_day = day or datetime.now(UTC).strftime("%Y%m%d")
    return f"provider_budget:{provider_label}:{metric_day}"
