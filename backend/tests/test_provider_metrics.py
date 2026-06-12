from datetime import UTC, datetime

import pytest
from redis.exceptions import RedisError

from app.core.errors import ApiError
from app.modules.places.provider_metrics import (
    PROVIDER_BUDGET_COUNT_SCRIPT,
    PROVIDER_BUDGET_RESERVATION_SCRIPT,
    PROVIDER_METRIC_INCREMENT_SCRIPT,
    provider_budget_count_today,
    provider_budget_count_result,
    provider_budget_reservation_result,
    provider_call_count_today,
    provider_daily_budget_key,
    provider_metric_label,
    provider_status_label,
    record_provider_call,
    redis_count_value,
    reserve_provider_call_budget,
)


async def test_provider_budget_reservation_sets_expiring_daily_counter(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    redis = FakeBudgetRedis(current=0)
    monkeypatch.setattr("app.modules.places.provider_metrics.redis_client", redis)

    await reserve_provider_call_budget("google_places", 5)

    assert redis.incremented_keys == [provider_daily_budget_key("google_places")]
    assert redis.expired_keys == [(provider_daily_budget_key("google_places"), 60 * 60 * 48)]


async def test_provider_budget_reservation_rejects_over_limit(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    redis = FakeBudgetRedis(current=5)
    monkeypatch.setattr("app.modules.places.provider_metrics.redis_client", redis)

    with pytest.raises(ApiError) as exc_info:
        await reserve_provider_call_budget("google_places", 5)

    assert exc_info.value.status_code == 503
    assert exc_info.value.code == "provider_daily_limit_exceeded"
    assert redis.incremented_keys == []


async def test_provider_budget_reservation_fails_closed_on_redis_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr("app.modules.places.provider_metrics.redis_client", FailingBudgetRedis())

    with pytest.raises(ApiError) as exc_info:
        await reserve_provider_call_budget("google_places", 5)

    assert exc_info.value.status_code == 503
    assert exc_info.value.code == "provider_budget_unavailable"


async def test_provider_budget_count_returns_none_on_redis_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr("app.modules.places.provider_metrics.redis_client", FailingBudgetRedis())

    assert await provider_budget_count_today("google_places") is None


async def test_provider_budget_count_repairs_corrupted_daily_counter(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    redis = FakeBudgetRedis(current=0, value="not-a-count")
    monkeypatch.setattr("app.modules.places.provider_metrics.redis_client", redis)

    assert await provider_budget_count_today("google_places") == 0
    assert redis.deleted_keys == [provider_daily_budget_key("google_places")]


async def test_provider_budget_count_maintains_daily_counter_ttl(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    redis = FakeBudgetRedis(current=3, ttl=-1)
    monkeypatch.setattr("app.modules.places.provider_metrics.redis_client", redis)

    assert await provider_budget_count_today("google_places") == 3
    assert redis.expired_keys == [(provider_daily_budget_key("google_places"), 60 * 60 * 48)]


async def test_record_provider_call_sets_expiring_metric_counter(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    redis = FakeMetricRedis(current=0)
    monkeypatch.setattr("app.modules.places.provider_metrics.redis_client", redis)

    await record_provider_call("google_places", "details", 200)

    day = datetime.now(UTC).strftime("%Y%m%d")
    assert redis.incremented_keys == [f"provider_metrics:google_places:details:{day}:200"]
    assert redis.expired_keys == [
        (f"provider_metrics:google_places:details:{day}:200", 60 * 60 * 48)
    ]


async def test_provider_call_count_today_uses_normalized_provider_label(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    redis = FakeCountRedis(
        keys=["provider_metrics:unknown:details:20260611:200"],
        values=["2", "not-a-count", "-1"],
    )
    monkeypatch.setattr("app.modules.places.provider_metrics.redis_client", redis)

    assert await provider_call_count_today("../google") == 2

    day = datetime.now(UTC).strftime("%Y%m%d")
    assert redis.scan_matches == [(f"provider_metrics:unknown:*:{day}:*", 100)]


def test_redis_count_value_ignores_corrupted_metric_values() -> None:
    assert redis_count_value("3") == 3
    assert redis_count_value(None) == 0
    assert redis_count_value("-2") == 0
    assert redis_count_value("not-a-count") == 0


def test_provider_budget_reservation_result_rejects_malformed_redis_results() -> None:
    assert provider_budget_reservation_result([1, "3"]) == (True, 3)
    assert provider_budget_reservation_result([0, "5"]) == (False, 5)
    with pytest.raises(ValueError):
        provider_budget_reservation_result("bad")


def test_provider_budget_count_result_rejects_malformed_redis_results() -> None:
    assert provider_budget_count_result("3") == 3
    with pytest.raises(ValueError):
        provider_budget_count_result("bad")
    with pytest.raises(ValueError):
        provider_budget_count_result("-1")


def test_provider_budget_reservation_script_repairs_corrupted_counters() -> None:
    assert 'redis.call("DEL", KEYS[1])' in PROVIDER_BUDGET_RESERVATION_SCRIPT
    assert 'redis.call("TTL", KEYS[1])' in PROVIDER_BUDGET_RESERVATION_SCRIPT


def test_provider_budget_count_script_repairs_corrupted_counters() -> None:
    assert 'redis.call("DEL", KEYS[1])' in PROVIDER_BUDGET_COUNT_SCRIPT
    assert 'redis.call("TTL", KEYS[1])' in PROVIDER_BUDGET_COUNT_SCRIPT


def test_provider_metric_increment_script_repairs_corrupted_counters() -> None:
    assert 'redis.call("DEL", KEYS[1])' in PROVIDER_METRIC_INCREMENT_SCRIPT
    assert 'redis.call("TTL", KEYS[1])' in PROVIDER_METRIC_INCREMENT_SCRIPT


def test_provider_metric_label_rejects_unsafe_redis_key_values() -> None:
    assert provider_metric_label(" google_places ") == "google_places"
    assert provider_metric_label("google*places") == "unknown"
    assert provider_metric_label("../google") == "unknown"
    assert provider_metric_label("x" * 81) == "unknown"
    assert provider_metric_label(None) == "unknown"


def test_provider_status_label_rejects_invalid_status_values() -> None:
    assert provider_status_label(200) == "200"
    assert provider_status_label("504") == "504"
    assert provider_status_label(99) == "000"
    assert provider_status_label(600) == "000"
    assert provider_status_label(True) == "000"
    assert provider_status_label("bad") == "000"


class FakeBudgetRedis:
    def __init__(self, *, current: int, value: object = None, ttl: int = 60) -> None:
        self.current = current
        self.value = value if value is not None else str(current)
        self.ttl = ttl
        self.deleted_keys: list[str] = []
        self.incremented_keys: list[str] = []
        self.expired_keys: list[tuple[str, int]] = []

    async def eval(
        self,
        script: str,
        numkeys: int,
        key: str,
        *args: int,
    ) -> list[int] | int:
        assert script
        assert numkeys == 1
        if script == PROVIDER_BUDGET_COUNT_SCRIPT:
            ttl_seconds = args[0]
            try:
                count = int(self.value or 0)
            except (TypeError, ValueError):
                self.deleted_keys.append(key)
                return 0
            if count < 0:
                self.deleted_keys.append(key)
                return 0
            if self.ttl < 0:
                self.expired_keys.append((key, ttl_seconds))
            return count
        daily_limit, ttl_seconds = args
        if self.current >= daily_limit:
            return [0, self.current]
        self.current += 1
        self.incremented_keys.append(key)
        if self.current == 1:
            self.expired_keys.append((key, ttl_seconds))
        return [1, self.current]

    async def get(self, key: str) -> object:
        return self.value


class FakeMetricRedis:
    def __init__(self, *, current: int) -> None:
        self.current = current
        self.incremented_keys: list[str] = []
        self.expired_keys: list[tuple[str, int]] = []

    async def eval(
        self,
        script: str,
        numkeys: int,
        key: str,
        ttl_seconds: int,
    ) -> int:
        assert script
        assert numkeys == 1
        self.current += 1
        self.incremented_keys.append(key)
        if self.current == 1:
            self.expired_keys.append((key, ttl_seconds))
        return self.current


class FakeCountRedis:
    def __init__(self, *, keys: list[str], values: list[object]) -> None:
        self.keys = keys
        self.values = values
        self.scan_matches: list[tuple[str, int]] = []

    async def scan_iter(self, *, match: str, count: int):
        self.scan_matches.append((match, count))
        for key in self.keys:
            yield key

    async def mget(self, keys: list[str]) -> list[object]:
        assert keys == self.keys
        return self.values


class FailingBudgetRedis:
    async def eval(
        self,
        script: str,
        numkeys: int,
        key: str,
        *args: int,
    ) -> list[int]:
        raise RedisError("down")

    async def get(self, key: str) -> object:
        raise RedisError("down")
