from dataclasses import dataclass
from datetime import UTC, datetime
from decimal import Decimal
from math import isfinite
from uuid import UUID

from geoalchemy2 import WKTElement
from sqlalchemy import Select, Text as SqlText, bindparam, func, select, text, update
from sqlalchemy.dialects.postgresql import ARRAY, insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import ModerationStatus, Place, PlaceEnrichment, PlaceReport
from app.modules.places.normalizer import normalize_place_name
from app.modules.places.places_schemas import ExternalPlaceResult, ReportPlaceRequest

REPORT_SIGNAL_CACHE_TOKEN_SQL = """
                select
                  coalesce(count(*) filter (where status = 'open'), 0)::integer
                    as open_report_count,
                  coalesce(extract(epoch from max(created_at)), 0)::bigint
                    as latest_report_created_at,
                  coalesce(extract(epoch from max(resolved_at)), 0)::bigint
                    as latest_report_resolved_at
                from place_reports
                """


@dataclass(frozen=True)
class PlaceRecord:
    place_id: UUID
    provider_primary: str
    provider_place_id: str
    name: str
    category_labels: list[str]
    latitude: float
    longitude: float
    distance_meters: int | None
    rating: float | None
    review_count: int | None
    price_level: str | None
    address: str | None
    opening_hours: dict[str, object] | None
    photos: list[dict[str, object]]
    business_status: str | None
    moderation_status: str
    data_freshness_at: datetime
    summary: str | None
    tourist_appeal: str | None
    best_for: list[str]
    best_time_to_visit: str | None
    estimated_visit_minutes: int | None
    practical_notes: list[str]
    hidden_gem_score: float | None
    photo_spot_score: float | None
    family_friendly: bool | None
    rainy_day_friendly: bool | None
    accessibility_notes: str | None
    website_uri: str | None
    phone_number: str | None
    tourist_quality_score: float | None
    safety_score: float | None
    editorial_tags: list[str]
    trending_score_7d: float
    open_report_count: int = 0
    enrichment_reviewed_by_admin: bool = False


def _float(value: object) -> float | None:
    if isinstance(value, Decimal):
        normalized = float(value)
        return normalized if isfinite(normalized) else None
    if isinstance(value, int | float):
        normalized = float(value)
        return normalized if isfinite(normalized) else None
    return None


def _int(value: object) -> int | None:
    if isinstance(value, Decimal):
        return int(value)
    if isinstance(value, int):
        return value
    return None


def _list_str(value: object) -> list[str]:
    if isinstance(value, list):
        return [item for item in value if isinstance(item, str)]
    return []


def _list_dict(value: object) -> list[dict[str, object]]:
    if isinstance(value, list):
        return [item for item in value if isinstance(item, dict)]
    return []


def _dict(value: object) -> dict[str, object] | None:
    if isinstance(value, dict):
        return value
    return None


def place_record_from_mapping(mapping) -> PlaceRecord:
    return PlaceRecord(
        place_id=mapping["place_id"],
        provider_primary=mapping["provider_primary"],
        provider_place_id=mapping["provider_place_id"],
        name=mapping["name"],
        category_labels=_list_str(mapping["categories"]),
        latitude=float(mapping["latitude"]),
        longitude=float(mapping["longitude"]),
        distance_meters=_int(mapping.get("distance_meters")),
        rating=_float(mapping.get("rating")),
        review_count=mapping.get("review_count"),
        price_level=mapping.get("price_level"),
        address=mapping.get("address"),
        opening_hours=_dict(mapping.get("opening_hours")),
        photos=_list_dict(mapping.get("photos")),
        business_status=mapping.get("business_status"),
        moderation_status=mapping["moderation_status"],
        data_freshness_at=mapping["data_freshness_at"],
        summary=mapping.get("summary"),
        tourist_appeal=mapping.get("tourist_appeal"),
        best_for=_list_str(mapping.get("best_for")),
        best_time_to_visit=mapping.get("best_time_to_visit"),
        estimated_visit_minutes=mapping.get("estimated_visit_minutes"),
        practical_notes=_list_str(mapping.get("practical_notes")),
        hidden_gem_score=_float(mapping.get("hidden_gem_score")),
        photo_spot_score=_float(mapping.get("photo_spot_score")),
        family_friendly=mapping.get("family_friendly"),
        rainy_day_friendly=mapping.get("rainy_day_friendly"),
        accessibility_notes=mapping.get("accessibility_notes"),
        website_uri=mapping.get("website_uri"),
        phone_number=mapping.get("phone_number"),
        tourist_quality_score=_float(mapping.get("tourist_quality_score")),
        safety_score=_float(mapping.get("safety_score")),
        editorial_tags=_list_str(mapping.get("editorial_tags")),
        trending_score_7d=_float(mapping.get("trending_score_7d")) or 0.0,
        open_report_count=_int(mapping.get("open_report_count")) or 0,
        enrichment_reviewed_by_admin=mapping.get("enrichment_reviewed_by_admin") is True,
    )


class PlacesRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def upsert_external_place(self, place: ExternalPlaceResult) -> UUID:
        now = datetime.now(UTC)
        stmt = insert(Place).values(
            name=place.name,
            normalized_name=normalize_place_name(place.name),
            provider_primary=place.provider,
            provider_place_id=place.provider_place_id,
            location=WKTElement(f"POINT({place.longitude} {place.latitude})", srid=4326),
            address=place.address,
            country_code=place.country_code,
            city=place.city,
            categories=place.categories,
            rating=place.rating,
            review_count=place.review_count,
            price_level=place.price_level,
            website_uri=place.website_uri,
            phone_number=place.phone_number,
            opening_hours=place.opening_hours,
            photos=[photo.model_dump() for photo in place.photos],
            business_status=place.business_status,
            raw_provider_payload=place.raw_provider_payload,
            data_freshness_at=now,
        )
        update_values = {
            "name": stmt.excluded.name,
            "normalized_name": stmt.excluded.normalized_name,
            "location": stmt.excluded.location,
            "address": stmt.excluded.address,
            "country_code": stmt.excluded.country_code,
            "city": stmt.excluded.city,
            "categories": stmt.excluded.categories,
            "rating": stmt.excluded.rating,
            "review_count": stmt.excluded.review_count,
            "price_level": stmt.excluded.price_level,
            "website_uri": stmt.excluded.website_uri,
            "phone_number": stmt.excluded.phone_number,
            "opening_hours": stmt.excluded.opening_hours,
            "photos": stmt.excluded.photos,
            "business_status": stmt.excluded.business_status,
            "raw_provider_payload": stmt.excluded.raw_provider_payload,
            "data_freshness_at": stmt.excluded.data_freshness_at,
            "updated_at": func.now(),
        }
        stmt = stmt.on_conflict_do_update(
            constraint="places_provider_place_uq",
            set_=update_values,
        ).returning(Place.id)
        result = await self.session.execute(stmt)
        return result.scalar_one()

    async def upsert_external_places(self, places: list[ExternalPlaceResult]) -> list[UUID]:
        ids: list[UUID] = []
        for place in places:
            ids.append(await self.upsert_external_place(place))
        return ids

    async def discovery_report_cache_token(self) -> str:
        rows = await self.session.execute(text(REPORT_SIGNAL_CACHE_TOKEN_SQL))
        mapping = rows.mappings().one()
        return (
            f"reports:{_int(mapping.get('open_report_count')) or 0}:"
            f"{_int(mapping.get('latest_report_created_at')) or 0}:"
            f"{_int(mapping.get('latest_report_resolved_at')) or 0}"
        )

    async def get_place_by_id(self, place_id: UUID) -> PlaceRecord | None:
        rows = await self.session.execute(
            text(
                """
                select
                  p.id as place_id,
                  p.provider_primary,
                  p.provider_place_id,
                  p.name,
                  p.categories,
                  ST_Y(p.location::geometry) as latitude,
                  ST_X(p.location::geometry) as longitude,
                  null::integer as distance_meters,
                  p.rating,
                  p.review_count,
                  p.price_level,
                  p.address,
                  p.opening_hours,
                  p.photos,
                  p.business_status,
                  p.moderation_status,
                  p.data_freshness_at,
                  p.website_uri,
                  p.phone_number,
                  p.tourist_quality_score,
                  p.safety_score,
                  p.editorial_tags,
                  coalesce(t.score_7d, 0) as trending_score_7d,
                  coalesce(r.open_report_count, 0)::integer as open_report_count,
                  e.summary,
                  e.tourist_appeal,
                  coalesce(e.reviewed_by_admin, false) as enrichment_reviewed_by_admin,
                  e.best_for,
                  e.best_time_to_visit,
                  e.estimated_visit_minutes,
                  e.practical_notes,
                  e.hidden_gem_score,
                  e.photo_spot_score,
                  e.family_friendly,
                  e.rainy_day_friendly,
                  e.accessibility_notes
                from places p
                left join place_enrichments e on e.place_id = p.id
                left join place_trending_scores t on t.place_id = p.id
                left join (
                  select place_id, count(*)::integer as open_report_count
                  from place_reports
                  where status = 'open'
                  group by place_id
                ) r on r.place_id = p.id
                where p.id = :place_id
                """
            ),
            {"place_id": place_id},
        )
        mapping = rows.mappings().first()
        return place_record_from_mapping(mapping) if mapping else None

    async def search_nearby(
        self,
        *,
        latitude: float,
        longitude: float,
        radius_meters: int,
        limit: int,
        categories: list[str],
    ) -> list[PlaceRecord]:
        category_filter = ""
        params: dict[str, object] = {
            "latitude": latitude,
            "longitude": longitude,
            "radius_meters": radius_meters,
            "limit": limit,
        }
        if categories:
            category_filter = "and p.categories ?| :categories"
            params["categories"] = categories
        nearby_query = text(
            f"""
                select
                  p.id as place_id,
                  p.provider_primary,
                  p.provider_place_id,
                  p.name,
                  p.categories,
                  ST_Y(p.location::geometry) as latitude,
                  ST_X(p.location::geometry) as longitude,
                  round(ST_Distance(
                    p.location,
                    ST_SetSRID(ST_MakePoint(:longitude, :latitude), 4326)::geography
                  ))::integer as distance_meters,
                  p.rating,
                  p.review_count,
                  p.price_level,
                  p.address,
                  p.opening_hours,
                  p.photos,
                  p.business_status,
                  p.moderation_status,
                  p.data_freshness_at,
                  p.website_uri,
                  p.phone_number,
                  p.tourist_quality_score,
                  p.safety_score,
                  p.editorial_tags,
                  coalesce(t.score_7d, 0) as trending_score_7d,
                  coalesce(r.open_report_count, 0)::integer as open_report_count,
                  e.summary,
                  e.tourist_appeal,
                  coalesce(e.reviewed_by_admin, false) as enrichment_reviewed_by_admin,
                  e.best_for,
                  e.best_time_to_visit,
                  e.estimated_visit_minutes,
                  e.practical_notes,
                  e.hidden_gem_score,
                  e.photo_spot_score,
                  e.family_friendly,
                  e.rainy_day_friendly,
                  e.accessibility_notes
                from places p
                left join place_enrichments e on e.place_id = p.id
                left join place_trending_scores t on t.place_id = p.id
                left join (
                  select place_id, count(*)::integer as open_report_count
                  from place_reports
                  where status = 'open'
                  group by place_id
                ) r on r.place_id = p.id
                where
                  p.moderation_status = 'approved'
                  and p.business_status is distinct from 'CLOSED_PERMANENTLY'
                  and ST_DWithin(
                    p.location,
                    ST_SetSRID(ST_MakePoint(:longitude, :latitude), 4326)::geography,
                    :radius_meters
                  )
                  {category_filter}
                order by ST_Distance(
                    p.location,
                    ST_SetSRID(ST_MakePoint(:longitude, :latitude), 4326)::geography
                  ) asc
                limit :limit
                """
        )
        if categories:
            nearby_query = nearby_query.bindparams(
                bindparam("categories", type_=ARRAY(SqlText()))
            )
        rows = await self.session.execute(nearby_query, params)
        return [place_record_from_mapping(row) for row in rows.mappings().all()]

    async def create_report(
        self,
        *,
        place_id: UUID,
        user_id: UUID | None,
        request: ReportPlaceRequest,
    ) -> tuple[PlaceReport, bool]:
        await self.session.execute(
            select(Place.id).where(Place.id == place_id).with_for_update()
        )
        existing_open_count = await self.session.scalar(
            select(func.count(PlaceReport.id)).where(
                PlaceReport.place_id == place_id,
                PlaceReport.status == "open",
            )
        )
        report = PlaceReport(
            user_id=user_id,
            place_id=place_id,
            reason=request.reason,
            description=request.description,
        )
        self.session.add(report)
        review_threshold_reached = report_review_threshold_reached(
            existing_open_count=int(existing_open_count or 0)
        )
        if review_threshold_reached:
            await self.session.execute(
                update(Place)
                .where(Place.id == place_id)
                .values(
                    moderation_status=ModerationStatus.needs_review.value,
                    updated_at=func.now(),
                )
            )
        await self.session.flush()
        return report, review_threshold_reached

    async def get_provider_identity(self, place_id: UUID) -> tuple[str, str] | None:
        stmt: Select[tuple[str, str]] = select(
            Place.provider_primary,
            Place.provider_place_id,
        ).where(Place.id == place_id)
        result = await self.session.execute(stmt)
        return result.one_or_none()

    async def upsert_enrichment(
        self,
        *,
        place_id: UUID,
        summary: str | None,
        tourist_appeal: str | None,
        best_for: list[str],
        practical_notes: list[str],
        estimated_visit_minutes: int | None,
        best_time_to_visit: str | None,
        hidden_gem_score: float | None,
        photo_spot_score: float | None,
        family_friendly: bool | None,
        rainy_day_friendly: bool | None,
        accessibility_notes: str | None,
        ai_model: str | None,
        ai_confidence: str | None,
        source_fields_used: list[str],
        reviewed_by_admin: bool,
    ) -> None:
        stmt = insert(PlaceEnrichment).values(
            place_id=place_id,
            summary=summary,
            tourist_appeal=tourist_appeal,
            best_for=best_for,
            practical_notes=practical_notes,
            estimated_visit_minutes=estimated_visit_minutes,
            best_time_to_visit=best_time_to_visit,
            hidden_gem_score=hidden_gem_score,
            photo_spot_score=photo_spot_score,
            family_friendly=family_friendly,
            rainy_day_friendly=rainy_day_friendly,
            accessibility_notes=accessibility_notes,
            ai_model=ai_model,
            ai_confidence=ai_confidence,
            source_fields_used=source_fields_used,
            reviewed_by_admin=reviewed_by_admin,
        )
        stmt = stmt.on_conflict_do_update(
            index_elements=[PlaceEnrichment.place_id],
            set_={
                "summary": stmt.excluded.summary,
                "tourist_appeal": stmt.excluded.tourist_appeal,
                "best_for": stmt.excluded.best_for,
                "practical_notes": stmt.excluded.practical_notes,
                "estimated_visit_minutes": stmt.excluded.estimated_visit_minutes,
                "best_time_to_visit": stmt.excluded.best_time_to_visit,
                "hidden_gem_score": stmt.excluded.hidden_gem_score,
                "photo_spot_score": stmt.excluded.photo_spot_score,
                "family_friendly": stmt.excluded.family_friendly,
                "rainy_day_friendly": stmt.excluded.rainy_day_friendly,
                "accessibility_notes": stmt.excluded.accessibility_notes,
                "ai_model": stmt.excluded.ai_model,
                "ai_confidence": stmt.excluded.ai_confidence,
                "source_fields_used": stmt.excluded.source_fields_used,
                "reviewed_by_admin": stmt.excluded.reviewed_by_admin,
                "updated_at": func.now(),
            },
        )
        await self.session.execute(stmt)


def report_review_threshold_reached(existing_open_count: int, threshold: int = 2) -> bool:
    return existing_open_count + 1 >= threshold
