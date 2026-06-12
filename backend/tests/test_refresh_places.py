from app.core.errors import ApiError
from app.jobs.refresh_places import (
    DEFAULT_STALE_GOOGLE_PLACE_REFRESH_LIMIT,
    MAX_STALE_GOOGLE_PLACE_REFRESH_LIMIT,
    bounded_stale_refresh_limit,
    close_google_places_provider,
    normalize_provider_refresh_language_code,
    provider_refresh_budget_exhausted,
)


def test_stale_google_place_refresh_limit_is_bounded() -> None:
    assert bounded_stale_refresh_limit(0) == 1
    assert bounded_stale_refresh_limit(50) == 50
    assert bounded_stale_refresh_limit(" 7 ") == 7
    assert bounded_stale_refresh_limit(10_000) == MAX_STALE_GOOGLE_PLACE_REFRESH_LIMIT


def test_stale_google_place_refresh_limit_falls_back_for_malformed_payloads() -> None:
    assert bounded_stale_refresh_limit("bad") == DEFAULT_STALE_GOOGLE_PLACE_REFRESH_LIMIT
    assert bounded_stale_refresh_limit(["50"]) == DEFAULT_STALE_GOOGLE_PLACE_REFRESH_LIMIT
    assert bounded_stale_refresh_limit(True) == DEFAULT_STALE_GOOGLE_PLACE_REFRESH_LIMIT
    assert bounded_stale_refresh_limit(3.5) == DEFAULT_STALE_GOOGLE_PLACE_REFRESH_LIMIT


def test_provider_refresh_language_code_uses_shared_validation() -> None:
    assert normalize_provider_refresh_language_code(" PT_BR ") == "pt-br"
    assert normalize_provider_refresh_language_code("bad/language") == "en"
    assert normalize_provider_refresh_language_code(None) == "en"


def test_provider_refresh_budget_exhaustion_is_terminal_for_refresh_jobs() -> None:
    assert provider_refresh_budget_exhausted(
        ApiError(503, "provider_daily_limit_exceeded", "limit"),
    )
    assert provider_refresh_budget_exhausted(
        ApiError(503, "provider_budget_unavailable", "unavailable"),
    )
    assert not provider_refresh_budget_exhausted(
        ApiError(502, "provider_unavailable", "temporary"),
    )


async def test_provider_refresh_close_helper_does_not_raise_cleanup_failures() -> None:
    class FailingProvider:
        closed = False

        async def aclose(self) -> None:
            self.closed = True
            raise RuntimeError("close failed")

    provider = FailingProvider()

    await close_google_places_provider(provider)  # type: ignore[arg-type]

    assert provider.closed
