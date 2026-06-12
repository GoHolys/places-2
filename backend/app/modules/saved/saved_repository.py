from uuid import UUID

from sqlalchemy import delete, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Place, SavedPlace
from app.modules.places.places_repository import (
    PlaceRecord,
    PlacesRepository,
    place_record_from_mapping,
)


class SavedRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session
        self.places = PlacesRepository(session)

    async def save(self, *, user_id: UUID, place_id: UUID, collection_name: str) -> None:
        statement = (
            insert(SavedPlace)
            .values(user_id=user_id, place_id=place_id, collection_name=collection_name)
            .on_conflict_do_nothing(constraint="saved_places_uq")
        )
        await self.session.execute(statement)

    async def unsave(
        self,
        *,
        user_id: UUID,
        place_id: UUID,
        collection_name: str | None,
    ) -> None:
        statement = delete(SavedPlace).where(
            SavedPlace.user_id == user_id,
            SavedPlace.place_id == place_id,
        )
        if collection_name is not None:
            statement = statement.where(SavedPlace.collection_name == collection_name)
        await self.session.execute(statement)

    async def list_saved_items(self, user_id: UUID, *, limit: int) -> list[tuple[UUID, str]]:
        result = await self.session.execute(saved_items_query(user_id, limit=limit))
        return [(place_id, collection_name) for place_id, collection_name in result.all()]

    async def list_saved_place_records(
        self,
        user_id: UUID,
        *,
        limit: int,
    ) -> list[tuple[PlaceRecord, str]]:
        rows = await self.session.execute(
            saved_place_records_query(user_id, limit=limit),
        )
        return [
            (place_record_from_mapping(row), row["collection_name"])
            for row in rows.mappings().all()
        ]


def saved_items_query(user_id: UUID, *, limit: int):
    return (
        select(SavedPlace.place_id, SavedPlace.collection_name)
        .join(Place, Place.id == SavedPlace.place_id)
        .where(
            SavedPlace.user_id == user_id,
            Place.moderation_status == "approved",
            Place.business_status.is_distinct_from("CLOSED_PERMANENTLY"),
        )
        .order_by(SavedPlace.created_at.desc())
        .limit(limit)
    )


def saved_place_records_query(user_id: UUID, *, limit: int):
    return text(
        """
        select
          s.collection_name,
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
        from saved_places s
        join places p on p.id = s.place_id
        left join place_enrichments e on e.place_id = p.id
        left join place_trending_scores t on t.place_id = p.id
        left join (
          select place_id, count(*)::integer as open_report_count
          from place_reports
          where status = 'open'
          group by place_id
        ) r on r.place_id = p.id
        where
          s.user_id = :user_id
          and p.moderation_status = 'approved'
          and p.business_status is distinct from 'CLOSED_PERMANENTLY'
        order by s.created_at desc
        limit :limit
        """
    ).bindparams(user_id=user_id, limit=limit)
