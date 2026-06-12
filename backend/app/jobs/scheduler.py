import asyncio
from collections.abc import Callable
from dataclasses import dataclass

import structlog

from app.core import tasks as tasks  # noqa: F401
from app.core.config import Settings, get_settings
from app.core.logging import safe_log_error
from app.jobs.cleanup_events import cleanup_old_events
from app.jobs.compute_trending import compute_trending_scores
from app.jobs.refresh_places import refresh_stale_google_places

logger = structlog.get_logger(__name__)


@dataclass(frozen=True)
class ScheduledJob:
    name: str
    interval_seconds: int
    enqueue: Callable[[], object]


def scheduled_jobs(settings: Settings) -> list[ScheduledJob]:
    jobs = [
        ScheduledJob(
            name="compute_trending_scores",
            interval_seconds=settings.trending_refresh_interval_minutes * 60,
            enqueue=compute_trending_scores.send,
        ),
        ScheduledJob(
            name="cleanup_old_events",
            interval_seconds=settings.analytics_cleanup_interval_minutes * 60,
            enqueue=cleanup_old_events.send,
        ),
    ]
    if settings.google_places_api_key is not None:
        jobs.append(
            ScheduledJob(
                name="refresh_stale_google_places",
                interval_seconds=settings.provider_refresh_interval_minutes * 60,
                enqueue=refresh_stale_google_places.send,
            )
        )
    return jobs


async def run_scheduler() -> None:
    jobs = scheduled_jobs(get_settings())
    next_runs = {job.name: 0.0 for job in jobs}
    loop = asyncio.get_running_loop()
    logger.info("job_scheduler_started", jobs=[job.name for job in jobs])
    while True:
        now = loop.time()
        for job in jobs:
            if now < next_runs[job.name]:
                continue
            try:
                job.enqueue()
                logger.info("scheduled_job_enqueued", job=job.name)
            except Exception as exc:  # noqa: BLE001
                logger.warning(
                    "scheduled_job_enqueue_failed",
                    job=job.name,
                    error=safe_log_error(exc),
                    error_type=type(exc).__name__,
                )
            next_runs[job.name] = now + job.interval_seconds
        await asyncio.sleep(next_sleep_seconds(jobs, next_runs, loop.time()))


def next_sleep_seconds(
    jobs: list[ScheduledJob],
    next_runs: dict[str, float],
    now: float,
) -> float:
    if not jobs:
        return 60.0

    due_in = min(max(1.0, next_runs.get(job.name, now) - now) for job in jobs)
    return min(60.0, due_in)


def main() -> None:
    try:
        asyncio.run(run_scheduler())
    except KeyboardInterrupt:
        logger.info("job_scheduler_stopped")


if __name__ == "__main__":
    main()
