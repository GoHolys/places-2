from uuid import UUID

import pytest
from redis.exceptions import RedisError

from app.core.errors import ApiError
from app.modules.write_limits import enforce_user_write_limit, user_write_limit_key

USER_ID = UUID("8b09097e-857d-4f41-9a0c-53da4ba7fb2c")


def test_user_write_limit_key_uses_canonical_user_id_and_safe_action() -> None:
    key = user_write_limit_key(user_id=USER_ID, action="save_place")

    assert key.startswith("user_write:save_place:")
    assert str(USER_ID) not in key


def test_user_write_limit_key_rejects_unsafe_actions() -> None:
    with pytest.raises(ValueError):
        user_write_limit_key(user_id=USER_ID, action="save place")


def test_user_write_limit_key_accepts_admin_and_provider_actions() -> None:
    actions = [
        "admin_moderation",
        "admin_enrichment",
        "admin_metadata",
        "admin_report",
        "delete_account",
        "provider_refresh",
        "update_preferences",
        "unsave_place",
    ]

    for action in actions:
        assert user_write_limit_key(user_id=USER_ID, action=action).startswith(
            f"user_write:{action}:"
        )


async def test_user_write_limit_allows_requests_below_limit() -> None:
    redis = FakeRedis(current=1)

    await enforce_user_write_limit(
        redis,
        user_id=USER_ID,
        action="save_place",
        limit=3,
        window_seconds=60,
    )

    assert redis.expired_keys


async def test_user_write_limit_rejects_requests_above_limit() -> None:
    with pytest.raises(ApiError) as exc_info:
        await enforce_user_write_limit(
            FakeRedis(current=4),
            user_id=USER_ID,
            action="save_place",
            limit=3,
            window_seconds=60,
        )

    assert exc_info.value.status_code == 429
    assert exc_info.value.code == "write_rate_limit_exceeded"


async def test_user_write_limit_fails_closed_when_redis_is_unavailable() -> None:
    with pytest.raises(ApiError) as exc_info:
        await enforce_user_write_limit(
            FailingRedis(),
            user_id=USER_ID,
            action="save_place",
            limit=3,
            window_seconds=60,
        )

    assert exc_info.value.status_code == 429
    assert exc_info.value.code == "write_rate_limit_exceeded"


class FakeRedis:
    def __init__(self, *, current: int) -> None:
        self.current = current
        self.expired_keys: list[tuple[str, int]] = []

    async def eval(
        self,
        script: str,
        numkeys: int,
        key: str,
        limit: int,
        window_seconds: int,
    ) -> list[int]:
        assert script
        assert numkeys == 1
        if self.current > limit:
            return [0, self.current]
        if self.current == 1:
            self.expired_keys.append((key, window_seconds))
        return [1, self.current]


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
