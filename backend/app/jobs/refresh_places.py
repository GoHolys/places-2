from datetime import UTC, datetime, timedelta
from uuid import UUID

import dramatiq
import structlog
from sqlalchemy import select

from app.core import tasks as tasks  # noqa: F401
from app.core.config import get_settings
from app.core.database import SessionLocal
from app.core.errors import ApiError
from app.core.logging import safe_log_text
from app.jobs.runtime import run_async_job
from app.models import Place
from app.modules.places.google_places import GooglePlacesProvider
from app.modules.places.places_repository import PlacesRepository
from app.modules.schema_validation import normalize_language_code

logger = structlog.get_logger(__name__)
MAX_STALE_GOOGLE_PLACE_REFRESH_LIMIT = 100
DEFAULT_STALE_GOOGLE_PLACE_REFRESH_LIMIT = 50
DEFAULT_PROVIDER_REFRESH_LANGUAGE_CODE = "en"
PROVIDER_BUDGET_ERROR_CODES = frozenset(
    {
        "provider_budget_unavailable",
        "provider_daily_limit_exceeded",
    }
)


@dramatiq.actor(max_retries=3)
def refresh_stale_google_places(
    limit: int = DEFAULT_STALE_GOOGLE_PLACE_REFRESH_LIMIT,
    language_code: str = DEFAULT_PROVIDER_REFRESH_LANGUAGE_CODE,
) -> None:
    run_async_job(_refresh_stale_google_places(limit, language_code))


async def _refresh_stale_google_places(limit: object, language_code: object) -> None:
    settings = get_settings()
    bounded_limit = bounded_stale_refresh_limit(limit)
    normalized_language_code = normalize_provider_refresh_language_code(language_code)
    stale_before = datetime.now(UTC) - timedelta(hours=settings.provider_stale_after_hours)
    async with SessionLocal() as session:
        result = await session.execute(
            select(Place.provider_place_id)
            .where(
                Place.provider_primary == "google_places",
                Place.data_freshness_at < stale_before,
                Place.moderation_status != "hidden",
            )
            .order_by(Place.data_freshness_at.asc())
            .limit(bounded_limit)
        )
        provider_ids = list(result.scalars().all())
        provider = GooglePlacesProvider()
        repository = PlacesRepository(session)
        try:
            for provider_place_id in provider_ids:
                try:
                    external = await provider.get_details(
                        provider_place_id,
                        normalized_language_code,
                    )
                except ApiError as exc:
                    logger.warning(
                        "stale_google_place_refresh_failed",
                        provider_place_id=provider_place_id,
                        error_code=exc.code,
                    )
                    if provider_refresh_budget_exhausted(exc):
                        logger.warning(
                            "stale_google_place_refresh_budget_stopped",
                            provider_place_id=provider_place_id,
                            error_code=exc.code,
                        )
                        break
                    continue
                await repository.upsert_external_place(external)
                await session.commit()
        finally:
            await close_google_places_provider(provider)


@dramatiq.actor(max_retries=3)
def refresh_google_place_by_id(place_id: str, language_code: str = "en") -> None:
    parsed_place_id = refresh_place_uuid(place_id)
    if parsed_place_id is None:
        logger.warning(
            "google_place_refresh_invalid_place_id",
            place_id=refresh_place_log_value(place_id),
        )
        return
    run_async_job(_refresh_google_place_by_id(parsed_place_id, language_code))


async def _refresh_google_place_by_id(place_id: UUID, language_code: str) -> None:
    normalized_language_code = normalize_provider_refresh_language_code(language_code)
    async with SessionLocal() as session:
        place = await session.get(Place, place_id)
        if place is None or place.provider_primary != "google_places":
            return
        provider = GooglePlacesProvider()
        repository = PlacesRepository(session)
        try:
            try:
                external = await provider.get_details(
                    place.provider_place_id,
                    normalized_language_code,
                )
            except ApiError as exc:
                if provider_refresh_budget_exhausted(exc):
                    logger.warning(
                        "google_place_refresh_budget_skipped",
                        place_id=str(place_id),
                        error_code=exc.code,
                    )
                    return
                raise
            await repository.upsert_external_place(external)
            await session.commit()
        finally:
            await close_google_places_provider(provider)


async def close_google_places_provider(provider: GooglePlacesProvider) -> None:
    try:
        await provider.aclose()
    except Exception as exc:  # noqa: BLE001
        logger.warning(
            "google_place_refresh_provider_close_failed",
            error_type=type(exc).__name__,
        )


def bounded_stale_refresh_limit(limit: object) -> int:
    if isinstance(limit, bool):
        return DEFAULT_STALE_GOOGLE_PLACE_REFRESH_LIMIT
    if isinstance(limit, int):
        parsed_limit = limit
    elif isinstance(limit, str):
        stripped = limit.strip()
        if not stripped.isdigit():
            return DEFAULT_STALE_GOOGLE_PLACE_REFRESH_LIMIT
        parsed_limit = int(stripped)
    else:
        return DEFAULT_STALE_GOOGLE_PLACE_REFRESH_LIMIT
    return min(max(parsed_limit, 1), MAX_STALE_GOOGLE_PLACE_REFRESH_LIMIT)


def normalize_provider_refresh_language_code(language_code: object) -> str:
    try:
        normalized = normalize_language_code(language_code)
    except ValueError:
        return DEFAULT_PROVIDER_REFRESH_LANGUAGE_CODE
    if isinstance(normalized, str):
        return normalized
    return DEFAULT_PROVIDER_REFRESH_LANGUAGE_CODE


def refresh_place_uuid(place_id: object) -> UUID | None:
    if not isinstance(place_id, str):
        return None
    try:
        return UUID(place_id)
    except ValueError:
        return None


def refresh_place_log_value(place_id: object) -> str:
    return safe_log_text(place_id) or "invalid"


def provider_refresh_budget_exhausted(error: ApiError) -> bool:
    return error.code in PROVIDER_BUDGET_ERROR_CODES
