import re
from hashlib import sha256
from uuid import UUID

from app.core.errors import ApiError
from app.core.rate_limits import check_rate_limit

WRITE_LIMIT_ACTION_PATTERN = re.compile(r"^[a-z][a-z0-9_]*$")


async def enforce_user_write_limit(
    redis,
    *,
    user_id: UUID,
    action: str,
    limit: int,
    window_seconds: int,
) -> None:
    allowed = await check_rate_limit(
        redis,
        key=user_write_limit_key(user_id=user_id, action=action),
        limit=limit,
        window_seconds=window_seconds,
        fail_open=False,
    )
    if not allowed:
        raise ApiError(
            429,
            "write_rate_limit_exceeded",
            "Too many updates. Try again shortly.",
        )


def user_write_limit_key(*, user_id: UUID, action: str) -> str:
    if WRITE_LIMIT_ACTION_PATTERN.fullmatch(action) is None:
        raise ValueError("write limit action must be a lowercase identifier")
    user_part = sha256(str(user_id).encode("utf-8")).hexdigest()[:16]
    return f"user_write:{action}:{user_part}"
