import pytest
from redis.exceptions import RedisError
from sqlalchemy.exc import SQLAlchemyError

from app.core.errors import ApiError
from app.main import (
    expected_migration_head,
    expected_migration_heads,
    redis_ping_succeeded,
    verify_database_connection,
    verify_database_migrations,
    verify_redis,
)


def test_expected_migration_head_matches_repository_revision() -> None:
    assert expected_migration_head() == "0001_initial"


def test_expected_migration_heads_matches_repository_revision() -> None:
    assert expected_migration_heads() == frozenset({"0001_initial"})


def test_redis_ping_succeeded_accepts_expected_responses() -> None:
    assert redis_ping_succeeded(True)
    assert redis_ping_succeeded("PONG")
    assert redis_ping_succeeded(b"PONG")
    assert not redis_ping_succeeded(False)
    assert not redis_ping_succeeded("NOPE")


async def test_verify_redis_raises_stable_api_error() -> None:
    with pytest.raises(ApiError) as exc_info:
        await verify_redis(FailingRedis())

    assert exc_info.value.status_code == 503
    assert exc_info.value.code == "redis_unavailable"


async def test_verify_redis_raises_when_ping_is_false() -> None:
    with pytest.raises(ApiError) as exc_info:
        await verify_redis(FalseRedis())

    assert exc_info.value.status_code == 503
    assert exc_info.value.code == "redis_unavailable"


async def test_verify_database_connection_raises_stable_api_error() -> None:
    with pytest.raises(ApiError) as exc_info:
        await verify_database_connection(FailingSession())

    assert exc_info.value.status_code == 503
    assert exc_info.value.code == "database_unavailable"


async def test_verify_database_migrations_accepts_current_heads() -> None:
    await verify_database_migrations(RevisionSession(["0001_initial"]))


async def test_verify_database_migrations_rejects_pending_revision() -> None:
    with pytest.raises(ApiError) as exc_info:
        await verify_database_migrations(RevisionSession(["0000_previous"]))

    assert exc_info.value.status_code == 503
    assert exc_info.value.code == "database_migrations_pending"


async def test_verify_database_migrations_rejects_extra_revision() -> None:
    with pytest.raises(ApiError) as exc_info:
        await verify_database_migrations(RevisionSession(["0001_initial", "unexpected"]))

    assert exc_info.value.status_code == 503
    assert exc_info.value.code == "database_migrations_pending"


async def test_verify_database_migrations_raises_stable_api_error() -> None:
    with pytest.raises(ApiError) as exc_info:
        await verify_database_migrations(FailingSession())

    assert exc_info.value.status_code == 503
    assert exc_info.value.code == "database_migrations_unavailable"


class FailingRedis:
    async def ping(self) -> None:
        raise RedisError("down")


class FalseRedis:
    async def ping(self) -> bool:
        return False


class FailingSession:
    async def execute(self, query: object) -> None:
        raise SQLAlchemyError("down")


class RevisionSession:
    def __init__(self, revisions: list[str]) -> None:
        self.revisions = revisions

    async def execute(self, query: object) -> "RevisionResult":
        return RevisionResult(self.revisions)


class RevisionResult:
    def __init__(self, revisions: list[str]) -> None:
        self.revisions = revisions

    def scalars(self) -> "RevisionResult":
        return self

    def all(self) -> list[str]:
        return self.revisions
