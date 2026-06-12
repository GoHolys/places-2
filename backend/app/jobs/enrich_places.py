import json

import dramatiq
import structlog
from pydantic import ValidationError
from sqlalchemy import Select, select

from app.core import tasks as tasks  # noqa: F401
from app.core.config import get_settings
from app.core.database import SessionLocal
from app.core.errors import ApiError
from app.jobs.runtime import run_async_job
from app.models import Place, PlaceEnrichment
from app.modules.ai_enrichment.ai_enrichment_schemas import PlaceEnrichmentInput
from app.modules.ai_enrichment.ai_enrichment_service import AiEnrichmentService
from app.modules.places.places_repository import PlacesRepository

logger = structlog.get_logger(__name__)
DEFAULT_MISSING_PLACE_ENRICHMENT_LIMIT = 25
MAX_MISSING_PLACE_ENRICHMENT_LIMIT = 25
MAX_AI_PROVIDER_FACTS_JSON_CHARS = 6000
AI_PROVIDER_FACT_KEYS = (
    "id",
    "displayName",
    "primaryType",
    "types",
    "rating",
    "userRatingCount",
    "priceLevel",
    "formattedAddress",
    "businessStatus",
    "websiteUri",
    "nationalPhoneNumber",
    "internationalPhoneNumber",
)


@dramatiq.actor(max_retries=2)
def enrich_missing_places(limit: int = DEFAULT_MISSING_PLACE_ENRICHMENT_LIMIT) -> None:
    run_async_job(_enrich_missing_places(bounded_enrichment_limit(limit)))


async def _enrich_missing_places(limit: int) -> None:
    limit = bounded_enrichment_limit(limit)
    settings = get_settings()
    if settings.openai_api_key is None:
        logger.info("place_ai_enrichment_skipped", reason="openai_not_configured")
        return
    async with SessionLocal() as session:
        result = await session.execute(
            missing_place_enrichment_query(limit)
        )
        service = AiEnrichmentService()
        repository = PlacesRepository(session)
        for place in result.scalars().all():
            try:
                enrichment = await service.enrich_place(
                    PlaceEnrichmentInput(
                        name=place.name,
                        categories=place.categories,
                        address=place.address,
                        rating=float(place.rating) if place.rating is not None else None,
                        review_count=place.review_count,
                        opening_hours=place.opening_hours,
                        price_level=place.price_level,
                        provider_facts=provider_facts_for_ai(place.raw_provider_payload),
                    )
                )
            except (ApiError, ValidationError) as exc:
                logger.warning(
                    "place_ai_enrichment_failed",
                    place_id=str(place.id),
                    error_code=exc.code if isinstance(exc, ApiError) else "ai_input_invalid",
                )
                continue
            await repository.upsert_enrichment(
                place_id=place.id,
                summary=enrichment.summary,
                tourist_appeal=enrichment.tourist_appeal,
                best_for=enrichment.best_for,
                practical_notes=enrichment.practical_notes,
                estimated_visit_minutes=enrichment.estimated_visit_minutes,
                best_time_to_visit=None,
                hidden_gem_score=None,
                photo_spot_score=None,
                family_friendly=None,
                rainy_day_friendly=None,
                accessibility_notes=None,
                ai_model=settings.openai_model,
                ai_confidence=enrichment.confidence,
                source_fields_used=enrichment.source_fields_used,
                reviewed_by_admin=False,
            )
            await session.commit()


def bounded_enrichment_limit(limit: object) -> int:
    if isinstance(limit, bool) or not isinstance(limit, int):
        return DEFAULT_MISSING_PLACE_ENRICHMENT_LIMIT
    return max(1, min(limit, MAX_MISSING_PLACE_ENRICHMENT_LIMIT))


def missing_place_enrichment_query(limit: int) -> Select[tuple[Place]]:
    return (
        select(Place)
        .outerjoin(PlaceEnrichment, PlaceEnrichment.place_id == Place.id)
        .where(
            PlaceEnrichment.place_id.is_(None),
            Place.moderation_status == "approved",
            Place.business_status.is_distinct_from("CLOSED_PERMANENTLY"),
        )
        .limit(limit)
    )


def provider_facts_for_ai(payload: dict[str, object]) -> dict[str, object]:
    facts: dict[str, object] = {}
    for key in AI_PROVIDER_FACT_KEYS:
        if key not in payload:
            continue
        candidate = {**facts, key: payload[key]}
        if json_char_length(candidate) <= MAX_AI_PROVIDER_FACTS_JSON_CHARS:
            facts = candidate
    return facts


def json_char_length(value: object) -> int:
    try:
        return len(json.dumps(value, separators=(",", ":"), sort_keys=True))
    except TypeError:
        return MAX_AI_PROVIDER_FACTS_JSON_CHARS + 1
