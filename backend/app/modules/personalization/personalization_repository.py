from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession


@dataclass(frozen=True)
class CategoryAffinity:
    category: str
    score: float


RECENT_CATEGORY_AFFINITIES_SQL = """
                with weighted_events as (
                  select
                    e.place_id,
                    case e.event_type
                      when 'save' then 5.0
                      when 'directions_tap' then 4.0
                      when 'share' then 3.0
                      when 'open_details' then 1.5
                      when 'skip' then -3.0
                      when 'place_detail_time_spent' then
                        least(
                          3.0,
                          greatest(
                            0.0,
                            case
                              when char_length(e.metadata->>'duration_seconds') between 1 and 8
                                and e.metadata->>'duration_seconds' ~ '^[0-9]+(\\.[0-9]+)?$'
                              then (e.metadata->>'duration_seconds')::numeric / 60.0
                              else 0.0
                            end
                          )
                        )
                      when 'rating_submitted' then
                        case
                          when char_length(e.metadata->>'rating') between 1 and 3
                            and e.metadata->>'rating' ~ '^[0-9]+(\\.[0-9]+)?$'
                            and (e.metadata->>'rating')::numeric >= 4
                            and (e.metadata->>'rating')::numeric <= 5
                          then 4.0
                          when char_length(e.metadata->>'rating') between 1 and 3
                            and e.metadata->>'rating' ~ '^[0-9]+(\\.[0-9]+)?$'
                            and (e.metadata->>'rating')::numeric >= 1
                            and (e.metadata->>'rating')::numeric <= 2
                          then -4.0
                          else 0.0
                        end
                      else 0.0
                    end as weight
                  from user_place_events e
                  where e.user_id = :user_id
                    and e.place_id is not null
                    and e.created_at >= now() - (:window_days * interval '1 day')
                    and e.event_type in (
                      'save',
                      'directions_tap',
                      'share',
                      'open_details',
                      'skip',
                      'place_detail_time_spent',
                      'rating_submitted'
                    )
                )
                select categories.category, sum(weight)::float as score
                from weighted_events e
                join places p on p.id = e.place_id
                cross join lateral jsonb_array_elements_text(p.categories) as categories(category)
                where p.moderation_status = 'approved'
                  and p.business_status is distinct from 'CLOSED_PERMANENTLY'
                group by categories.category
                having sum(weight) > 0
                order by score desc, categories.category asc
                limit :limit
                """


class PersonalizationRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def recent_category_affinities(
        self,
        user_id: UUID,
        *,
        limit: int = 8,
        window_days: int = 30,
    ) -> list[CategoryAffinity]:
        result = await self.session.execute(
            text(RECENT_CATEGORY_AFFINITIES_SQL),
            {"user_id": user_id, "window_days": window_days, "limit": limit},
        )
        rows = result.mappings().all()
        return [
            CategoryAffinity(category=row["category"], score=float(row["score"]))
            for row in rows
            if isinstance(row["category"], str)
        ]
