import dramatiq
import structlog
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import tasks as tasks  # noqa: F401
from app.core.config import get_settings
from app.core.database import SessionLocal
from app.jobs.runtime import run_async_job

logger = structlog.get_logger(__name__)
ANALYTICS_CLEANUP_BATCH_SIZE = 5_000
MAX_ANALYTICS_CLEANUP_BATCHES = 20


@dramatiq.actor(max_retries=3)
def cleanup_old_events() -> None:
    run_async_job(_cleanup_old_events())


async def _cleanup_old_events() -> None:
    settings = get_settings()
    total_deleted = 0
    logger.info(
        "analytics_cleanup_started",
        retention_days=settings.analytics_event_retention_days,
        batch_size=ANALYTICS_CLEANUP_BATCH_SIZE,
        max_batches=MAX_ANALYTICS_CLEANUP_BATCHES,
    )
    async with SessionLocal() as session:
        for batch_number in range(1, MAX_ANALYTICS_CLEANUP_BATCHES + 1):
            deleted_count = await delete_old_events_batch(
                session,
                retention_days=settings.analytics_event_retention_days,
                batch_size=ANALYTICS_CLEANUP_BATCH_SIZE,
            )
            await session.commit()
            total_deleted += deleted_count
            logger.info(
                "analytics_cleanup_batch_deleted",
                batch=batch_number,
                deleted_count=deleted_count,
                total_deleted=total_deleted,
            )
            if deleted_count < ANALYTICS_CLEANUP_BATCH_SIZE:
                break
        else:
            logger.warning(
                "analytics_cleanup_batch_limit_reached",
                batch_size=ANALYTICS_CLEANUP_BATCH_SIZE,
                max_batches=MAX_ANALYTICS_CLEANUP_BATCHES,
                total_deleted=total_deleted,
            )
    logger.info("analytics_cleanup_finished", total_deleted=total_deleted)


async def delete_old_events_batch(
    session: AsyncSession,
    *,
    retention_days: int,
    batch_size: int,
) -> int:
    result = await session.execute(
        text(cleanup_old_events_sql()),
        {"retention_days": retention_days, "batch_size": batch_size},
    )
    return int(result.scalar_one())


def cleanup_old_events_sql() -> str:
    return """
        with expired_events as (
          select id
          from user_place_events
          where created_at < now() - (
            cast(:retention_days as integer) * interval '1 day'
          )
          order by created_at asc
          limit cast(:batch_size as integer)
          for update skip locked
        ),
        deleted_events as (
          delete from user_place_events
          using expired_events
          where user_place_events.id = expired_events.id
          returning 1
        )
        select count(*) from deleted_events
    """
