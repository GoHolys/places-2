from types import SimpleNamespace
from uuid import UUID

import pytest

from app.core.errors import ApiError
from app.modules.users import users_router

USER_ID = UUID("8b09097e-857d-4f41-9a0c-53da4ba7fb2c")


async def test_delete_me_enforces_write_limit_before_soft_delete(monkeypatch) -> None:
    calls: list[tuple[object, ...]] = []

    class FakeService:
        async def delete_account(self, user_id: UUID) -> None:
            calls.append(("delete", user_id))

    async def fake_enforce_user_write_limit(
        redis,
        *,
        user_id: UUID,
        action: str,
        limit: int,
        window_seconds: int,
    ) -> None:
        calls.append(("limit", redis, user_id, action, limit, window_seconds))

    monkeypatch.setattr(users_router, "enforce_user_write_limit", fake_enforce_user_write_limit)

    redis = object()
    user = SimpleNamespace(id=USER_ID)
    service = FakeService()

    await users_router.delete_me(redis=redis, user=user, service=service)

    assert calls == [
        ("limit", redis, USER_ID, "delete_account", 3, 60 * 60),
        ("delete", USER_ID),
    ]


async def test_delete_me_does_not_delete_when_write_limited(monkeypatch) -> None:
    calls: list[str] = []

    class FakeService:
        async def delete_account(self, user_id: UUID) -> None:
            calls.append("delete")

    async def fake_enforce_user_write_limit(*_args, **_kwargs) -> None:
        raise ApiError(429, "write_rate_limit_exceeded", "Too many updates.")

    monkeypatch.setattr(users_router, "enforce_user_write_limit", fake_enforce_user_write_limit)

    with pytest.raises(ApiError) as exc_info:
        await users_router.delete_me(
            redis=object(),
            user=SimpleNamespace(id=USER_ID),
            service=FakeService(),
        )

    assert exc_info.value.code == "write_rate_limit_exceeded"
    assert calls == []
