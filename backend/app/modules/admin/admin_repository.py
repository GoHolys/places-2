import json
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from math import isfinite
from uuid import UUID

from sqlalchemy import func, select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rate_limits import safe_client_identifier
from app.models import AuditLog, Place, PlaceReport, PlaceTrendingScore
from app.modules.admin.audit_metadata import normalize_audit_metadata, normalize_audit_text
from app.modules.places.places_repository import PlaceRecord, place_record_from_mapping

MAX_AUDIT_USER_AGENT_LENGTH = 512


def _float(value: object) -> float:
    if isinstance(value, Decimal):
        normalized = float(value)
        return normalized if isfinite(normalized) else 0.0
    if isinstance(value, int | float):
        normalized = float(value)
        return normalized if isfinite(normalized) else 0.0
    return 0.0


def _list_str(value: object) -> list[str]:
    if isinstance(value, list):
        return [item for item in value if isinstance(item, str)]
    return []


class AdminRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def pending_place_ids(self, limit: int) -> list[UUID]:
        result = await self.session.execute(
            select(Place.id)
            .where(Place.moderation_status.in_(["pending", "needs_review"]))
            .order_by(Place.updated_at.desc())
            .limit(limit)
        )
        return list(result.scalars().all())

    async def pending_place_records(self, limit: int) -> list[PlaceRecord]:
        rows = await self.session.execute(pending_place_records_query(limit))
        return [place_record_from_mapping(row) for row in rows.mappings().all()]

    async def place_ids(
        self,
        *,
        limit: int,
        status: str | None,
        city: str | None,
        category: str | None,
    ) -> list[UUID]:
        stmt = select(Place.id).order_by(Place.updated_at.desc()).limit(limit)
        if status:
            stmt = stmt.where(Place.moderation_status == status)
        if city:
            stmt = stmt.where(Place.city.ilike(like_contains_pattern(city), escape="\\"))
        if category:
            stmt = stmt.where(Place.categories.contains([category]))
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def place_records(
        self,
        *,
        limit: int,
        status: str | None,
        city: str | None,
        category: str | None,
    ) -> list[PlaceRecord]:
        rows = await self.session.execute(
            place_records_query(
                limit=limit,
                status=status,
                city=city,
                category=category,
            )
        )
        return [place_record_from_mapping(row) for row in rows.mappings().all()]

    async def update_moderation(self, *, place_id: UUID, status: str) -> bool:
        result = await self.session.execute(
            update(Place)
            .where(Place.id == place_id)
            .values(moderation_status=status, updated_at=datetime.now(UTC))
        )
        return result.rowcount > 0

    async def update_place_metadata(
        self,
        *,
        place_id: UUID,
        editorial_tags: list[str],
        tourist_quality_score: float | None,
        safety_score: float | None,
    ) -> bool:
        result = await self.session.execute(
            update(Place)
            .where(Place.id == place_id)
            .values(
                editorial_tags=editorial_tags,
                tourist_quality_score=tourist_quality_score,
                safety_score=safety_score,
                updated_at=datetime.now(UTC),
            )
        )
        return result.rowcount > 0

    async def open_reports(self, limit: int) -> list[tuple[PlaceReport, str | None, str | None]]:
        result = await self.session.execute(
            select(PlaceReport, Place.name, Place.moderation_status)
            .join(Place, Place.id == PlaceReport.place_id)
            .where(PlaceReport.status == "open")
            .order_by(PlaceReport.created_at.asc())
            .limit(limit)
        )
        return [(report, name, status) for report, name, status in result.all()]

    async def update_report_status(self, *, report_id: UUID, status: str) -> bool:
        values: dict[str, object] = {"status": status, "resolved_at": None}
        if status in {"resolved", "rejected"}:
            values["resolved_at"] = datetime.now(UTC)
        result = await self.session.execute(
            update(PlaceReport).where(PlaceReport.id == report_id).values(**values)
        )
        return result.rowcount > 0

    async def quality_metrics(self, stale_after_hours: int) -> dict[str, int]:
        stale_before = datetime.now(UTC) - timedelta(hours=stale_after_hours)
        open_reports = await self.session.scalar(
            select(func.count(PlaceReport.id)).where(PlaceReport.status == "open")
        )
        needs_review = await self.session.scalar(
            select(func.count(Place.id)).where(Place.moderation_status == "needs_review")
        )
        hidden = await self.session.scalar(
            select(func.count(Place.id)).where(Place.moderation_status == "hidden")
        )
        stale = await self.session.scalar(
            select(func.count(Place.id)).where(
                Place.provider_primary == "google_places",
                Place.data_freshness_at < stale_before,
            )
        )
        trending = await self.session.scalar(select(func.count(PlaceTrendingScore.place_id)))
        return {
            "open_reports": int(open_reports or 0),
            "needs_review_places": int(needs_review or 0),
            "hidden_places": int(hidden or 0),
            "stale_provider_places": int(stale or 0),
            "trending_places": int(trending or 0),
        }

    async def trending_places(self, limit: int) -> list[dict[str, object]]:
        result = await self.session.execute(
            select(
                Place.id,
                Place.name,
                Place.city,
                Place.categories,
                Place.moderation_status,
                Place.data_freshness_at,
                PlaceTrendingScore.score_24h,
                PlaceTrendingScore.score_7d,
                PlaceTrendingScore.score_30d,
                PlaceTrendingScore.computed_at,
            )
            .join(Place, Place.id == PlaceTrendingScore.place_id)
            .where(Place.moderation_status != "hidden")
            .order_by(PlaceTrendingScore.score_7d.desc(), Place.name.asc())
            .limit(limit)
        )
        return [
            {
                "place_id": row.id,
                "name": row.name,
                "city": row.city,
                "categories": _list_str(row.categories),
                "moderation_status": row.moderation_status,
                "data_freshness_at": row.data_freshness_at,
                "score_24h": _float(row.score_24h),
                "score_7d": _float(row.score_7d),
                "score_30d": _float(row.score_30d),
                "computed_at": row.computed_at,
            }
            for row in result
        ]

    async def stale_provider_places(
        self,
        *,
        stale_after_hours: int,
        limit: int,
    ) -> list[Place]:
        stale_before = datetime.now(UTC) - timedelta(hours=stale_after_hours)
        result = await self.session.execute(
            select(Place)
            .where(
                Place.provider_primary == "google_places",
                Place.data_freshness_at < stale_before,
                Place.moderation_status != "hidden",
            )
            .order_by(Place.data_freshness_at.asc(), Place.name.asc())
            .limit(limit)
        )
        return list(result.scalars().all())

    async def audit_logs(self, limit: int) -> list[AuditLog]:
        result = await self.session.execute(
            select(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit)
        )
        return list(result.scalars().all())

    async def audit(
        self,
        *,
        actor_user_id: UUID,
        action: str,
        entity_type: str,
        entity_id: UUID | None,
        metadata: dict[str, object],
        ip_address: str | None,
        user_agent: str | None,
    ) -> None:
        self.session.add(
            AuditLog(
                actor_user_id=actor_user_id,
                action=action,
                entity_type=entity_type,
                entity_id=entity_id,
                metadata_json=normalize_audit_metadata(metadata),
                ip_address=normalize_audit_ip_address(ip_address),
                user_agent=normalize_audit_user_agent(user_agent),
            )
        )


def normalize_audit_ip_address(value: object) -> str | None:
    normalized = strip_optional_string(value)
    if normalized is None or not isinstance(normalized, str):
        return None
    return safe_client_identifier(normalized)


def normalize_audit_user_agent(value: object) -> str | None:
    normalized = normalize_audit_text(value)
    if normalized is None:
        return None
    return normalized[:MAX_AUDIT_USER_AGENT_LENGTH]


def like_contains_pattern(value: str) -> str:
    return f"%{escape_like_filter(value)}%"


def escape_like_filter(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def pending_place_records_query(limit: int):
    return admin_place_records_query(
        where_sql="where p.moderation_status in ('pending', 'needs_review')",
        params={"limit": limit},
    )


def place_records_query(
    *,
    limit: int,
    status: str | None,
    city: str | None,
    category: str | None,
):
    filters: list[str] = []
    params: dict[str, object] = {"limit": limit}
    if status:
        filters.append("p.moderation_status = :status")
        params["status"] = status
    if city:
        filters.append("p.city ilike :city_pattern escape '\\'")
        params["city_pattern"] = like_contains_pattern(city)
    if category:
        filters.append("p.categories @> cast(:category_filter as jsonb)")
        params["category_filter"] = json.dumps([category])
    where_sql = f"where {' and '.join(filters)}" if filters else ""
    return admin_place_records_query(where_sql=where_sql, params=params)


def admin_place_records_query(*, where_sql: str, params: dict[str, object]):
    return text(
        f"""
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
        {where_sql}
        order by p.updated_at desc
        limit :limit
        """
    ).bindparams(**params)
