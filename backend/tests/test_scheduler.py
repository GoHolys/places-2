from app.core.config import Settings
from app.jobs.scheduler import ScheduledJob, next_sleep_seconds, scheduled_jobs


def test_scheduled_jobs_include_recurring_maintenance() -> None:
    settings = scheduler_settings(google_places_api_key="test-google-key")
    names = {job.name for job in scheduled_jobs(settings)}

    assert {
        "compute_trending_scores",
        "refresh_stale_google_places",
        "cleanup_old_events",
    }.issubset(names)


def test_scheduled_jobs_skip_provider_refresh_without_google_key() -> None:
    settings = scheduler_settings(google_places_api_key=None)
    names = {job.name for job in scheduled_jobs(settings)}

    assert "compute_trending_scores" in names
    assert "cleanup_old_events" in names
    assert "refresh_stale_google_places" not in names


def scheduler_settings(*, google_places_api_key: str | None) -> Settings:
    return Settings(
        environment="local",
        database_url="postgresql+asyncpg://places:places@localhost:5432/places",
        redis_url="redis://localhost:6379/0",
        jwt_secret_key="test-secret-with-enough-length",
        google_places_api_key=google_places_api_key,
    )


def test_next_sleep_seconds_is_bounded() -> None:
    jobs = [
        ScheduledJob(name="soon", interval_seconds=30, enqueue=lambda: None),
        ScheduledJob(name="later", interval_seconds=300, enqueue=lambda: None),
    ]

    assert next_sleep_seconds(jobs, {"soon": 5, "later": 300}, now=0) == 5
    assert next_sleep_seconds(jobs, {"soon": 120, "later": 300}, now=0) == 60


def test_next_sleep_seconds_handles_empty_schedule() -> None:
    assert next_sleep_seconds([], {}, now=0) == 60


def test_next_sleep_seconds_treats_missing_run_time_as_due() -> None:
    jobs = [ScheduledJob(name="missing", interval_seconds=30, enqueue=lambda: None)]

    assert next_sleep_seconds(jobs, {}, now=100) == 1
