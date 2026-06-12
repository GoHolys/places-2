from datetime import UTC, datetime

import dramatiq
from sqlalchemy import text

from app.core import tasks as tasks  # noqa: F401
from app.core.database import SessionLocal
from app.jobs.runtime import run_async_job

TRENDING_EVENT_WEIGHTS = {
    "save": 5,
    "directions_tap": 4,
    "share": 3,
    "rating_submitted": 3,
    "open_details": 2,
}
DEFAULT_TRENDING_EVENT_WEIGHT = 0
TRENDING_PER_ACTOR_EVENT_HOURLY_CAP = 3
TRENDING_ACTIVITY_WINDOW_DAYS = 30

COMPUTE_TRENDING_SCORES_SQL = """
                insert into place_trending_scores (
                  place_id,
                  score_24h,
                  score_7d,
                  score_30d,
                  computed_at
                )
                select
                  capped_events.place_id,
                  sum(
                    case
                      when latest_created_at >= now() - interval '24 hours'
                      then capped_event_count * weight
                      else 0
                    end
                  ) as score_24h,
                  sum(
                    case
                      when latest_created_at >= now() - interval '7 days'
                      then capped_event_count * weight
                      else 0
                    end
                  ) as score_7d,
                  sum(capped_event_count * weight) as score_30d,
                  :computed_at
                from (
                  select
                    place_id,
                    max(created_at) as latest_created_at,
                    least(
                      count(*),
                      cast(:per_actor_event_cap as bigint)
                    ) as capped_event_count,
                    case event_type
                      when 'save' then 5
                      when 'directions_tap' then 4
                      when 'open_details' then 2
                      when 'share' then 3
                      when 'rating_submitted' then 3
                      else 0
                    end as weight
                  from (
                    select
                      place_id,
                      event_type,
                      created_at,
                      date_trunc('hour', created_at) as event_hour,
                      coalesce(
                        user_id::text,
                        nullif(anonymous_session_id, ''),
                        'anonymous'
                      ) as actor_key
                    from user_place_events
                    where place_id is not null
                      and (
                        event_type in (
                          'save',
                          'directions_tap',
                          'open_details',
                          'share'
                        )
                        or (
                          event_type = 'rating_submitted'
                          and char_length(metadata->>'rating') between 1 and 3
                          and metadata->>'rating' ~ '^[0-9]+(\\.[0-9]+)?$'
                          and (metadata->>'rating')::numeric >= 4
                          and (metadata->>'rating')::numeric <= 5
                        )
                      )
                      and created_at >= now() - (
                        cast(:activity_window_days as integer) * interval '1 day'
                      )
                  ) recent_events
                  group by place_id, actor_key, event_type, event_hour
                ) capped_events
                join places p on p.id = capped_events.place_id
                where p.moderation_status = 'approved'
                  and p.business_status is distinct from 'CLOSED_PERMANENTLY'
                group by capped_events.place_id
                on conflict (place_id) do update set
                  score_24h = excluded.score_24h,
                  score_7d = excluded.score_7d,
                  score_30d = excluded.score_30d,
                  computed_at = excluded.computed_at
                """

RESET_STALE_TRENDING_SCORES_SQL = """
                update place_trending_scores
                set
                  score_24h = 0,
                  score_7d = 0,
                  score_30d = 0,
                  computed_at = :computed_at
                where not exists (
                  select 1
                  from user_place_events events
                  where events.place_id = place_trending_scores.place_id
                    and (
                      events.event_type in (
                        'save',
                        'directions_tap',
                        'open_details',
                        'share'
                      )
                      or (
                        events.event_type = 'rating_submitted'
                        and char_length(events.metadata->>'rating') between 1 and 3
                        and events.metadata->>'rating' ~ '^[0-9]+(\\.[0-9]+)?$'
                        and (events.metadata->>'rating')::numeric >= 4
                        and (events.metadata->>'rating')::numeric <= 5
                      )
                    )
                    and events.created_at >= now() - (
                      cast(:activity_window_days as integer) * interval '1 day'
                    )
                )
                or not exists (
                  select 1
                  from places p
                  where p.id = place_trending_scores.place_id
                    and p.moderation_status = 'approved'
                    and p.business_status is distinct from 'CLOSED_PERMANENTLY'
                )
                """


@dramatiq.actor(max_retries=3)
def compute_trending_scores() -> None:
    run_async_job(_compute_trending_scores())


def trending_event_weight(event_type: str) -> int:
    return TRENDING_EVENT_WEIGHTS.get(event_type, DEFAULT_TRENDING_EVENT_WEIGHT)


async def _compute_trending_scores() -> None:
    async with SessionLocal() as session:
        computed_at = datetime.now(UTC)
        await session.execute(
            text(COMPUTE_TRENDING_SCORES_SQL),
            {
                "computed_at": computed_at,
                "per_actor_event_cap": TRENDING_PER_ACTOR_EVENT_HOURLY_CAP,
                "activity_window_days": TRENDING_ACTIVITY_WINDOW_DAYS,
            },
        )
        await session.execute(
            text(RESET_STALE_TRENDING_SCORES_SQL),
            {
                "computed_at": computed_at,
                "activity_window_days": TRENDING_ACTIVITY_WINDOW_DAYS,
            },
        )
        await session.commit()
