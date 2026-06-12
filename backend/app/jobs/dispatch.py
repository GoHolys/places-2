import structlog

from app.core.config import get_settings
from app.core.logging import safe_log_error
from app.jobs.enrich_places import bounded_enrichment_limit, enrich_missing_places
from app.jobs.refresh_places import refresh_google_place_by_id, refresh_place_log_value

logger = structlog.get_logger(__name__)


def enqueue_missing_place_enrichment(limit: int = 25) -> None:
    if get_settings().openai_api_key is None:
        return
    try:
        enrich_missing_places.send(bounded_enrichment_limit(limit))
    except Exception as exc:  # noqa: BLE001
        logger.warning(
            "enqueue_missing_place_enrichment_failed",
            error=safe_log_error(exc),
            error_type=type(exc).__name__,
        )


def enqueue_google_place_refresh(place_id: str, language_code: str = "en") -> None:
    if get_settings().google_places_api_key is None:
        return
    try:
        refresh_google_place_by_id.send(place_id, language_code)
    except Exception as exc:  # noqa: BLE001
        logger.warning(
            "enqueue_google_place_refresh_failed",
            place_id=refresh_place_log_value(place_id),
            error=safe_log_error(exc),
            error_type=type(exc).__name__,
        )
