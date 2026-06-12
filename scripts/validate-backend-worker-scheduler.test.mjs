import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  validateBackendWorkerScheduler,
  validateComposeWorkerSchedulerText,
  validateSchedulerText,
  validateWorkerText
} from "./validate-backend-worker-scheduler.mjs";

test("accepts backend worker and scheduler wiring", () => {
  assert.deepEqual(validateBackendWorkerScheduler({ root: fixtureRoot() }), []);
});

test("rejects worker entrypoints that omit actor modules", () => {
  assert.deepEqual(validateWorkerText(workerText().replace("    refresh_places,\n", "")), [
    "backend worker must import cleanup, trending, enrichment, and provider-refresh job modules."
  ]);
});

test("rejects weakened scheduler wiring", () => {
  const errors = validateSchedulerText(
    schedulerText()
      .replace("@dataclass(frozen=True)", "@dataclass")
      .replace("settings.provider_refresh_interval_minutes * 60", "3600")
      .replace("if settings.google_places_api_key is not None:", "if True:")
      .replace("jobs = scheduled_jobs(get_settings())", "jobs = []")
      .replace("except Exception as exc:", "except ValueError as exc:")
      .replace("next_runs[job.name] = now + job.interval_seconds", "")
      .replace("return 60.0", "return 0.0")
      .replace("max(1.0, next_runs.get(job.name, now) - now)", "next_runs.get(job.name, now) - now")
  );

  assert.deepEqual(errors, [
    "backend scheduler must define immutable ScheduledJob entries with name, interval, and enqueue callback.",
    "backend scheduler must enqueue provider refresh only when Google Places is configured.",
    "backend scheduler must initialize due jobs from runtime settings and run continuously.",
    "backend scheduler must log typed enqueue failures and advance the next run instead of crashing or hot-looping.",
    "backend scheduler sleep calculation must avoid hot loops and cap idle sleep at 60 seconds."
  ]);
});

test("rejects scheduler enqueue failure logs without exception type", () => {
  const errors = validateSchedulerText(
    schedulerText().replace(", error_type=type(exc).__name__", "")
  );

  assert.deepEqual(errors, [
    "backend scheduler must log typed enqueue failures and advance the next run instead of crashing or hot-looping."
  ]);
});

test("rejects Compose worker and scheduler command drift", () => {
  const errors = validateComposeWorkerSchedulerText(
    composeText()
      .replace('command: ["dramatiq", "app.worker"]', 'command: ["python", "-m", "app.worker"]')
      .replace('command: ["python", "-m", "app.jobs.scheduler"]', 'command: ["python", "-m", "app.main"]')
      .replace(/healthcheck:\n      disable: true/g, "healthcheck:\n      test: disabled")
  );

  assert.deepEqual(errors, [
    "docker-compose.yml services.worker must run dramatiq app.worker.",
    "docker-compose.yml services.worker must explicitly disable container healthcheck.",
    "docker-compose.yml services.scheduler must run python -m app.jobs.scheduler.",
    "docker-compose.yml services.scheduler must explicitly disable container healthcheck."
  ]);
});

function fixtureRoot() {
  const root = mkdtempSync(join(tmpdir(), "places-backend-worker-scheduler-"));
  mkdirSync(join(root, "backend", "app", "jobs"), { recursive: true });
  writeFileSync(join(root, "backend", "app", "worker.py"), workerText());
  writeFileSync(join(root, "backend", "app", "jobs", "scheduler.py"), schedulerText());
  writeFileSync(join(root, "docker-compose.yml"), composeText());
  return root;
}

function workerText() {
  return `
from app.core import tasks as tasks
from app.jobs import (
    cleanup_events,
    compute_trending,
    enrich_places,
    refresh_places,
)
`;
}

function schedulerText() {
  return `
from collections.abc import Callable
from dataclasses import dataclass

from app.core import tasks as tasks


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
    while True:
        now = loop.time()
        for job in jobs:
            try:
                job.enqueue()
                logger.info("scheduled_job_enqueued", job=job.name)
            except Exception as exc:
                logger.warning("scheduled_job_enqueue_failed", job=job.name, error=str(exc), error_type=type(exc).__name__)
            next_runs[job.name] = now + job.interval_seconds
        await asyncio.sleep(next_sleep_seconds(jobs, next_runs, loop.time()))


def next_sleep_seconds(jobs: list[ScheduledJob], next_runs: dict[str, float], now: float) -> float:
    if not jobs:
        return 60.0
    due_in = min(max(1.0, next_runs.get(job.name, now) - now) for job in jobs)
    return min(60.0, due_in)
`;
}

function composeText() {
  return `
services:
  worker:
    build:
      context: ./backend
    environment: *backend-environment
    depends_on:
      migrate:
        condition: service_completed_successfully
      redis:
        condition: service_healthy
    command: ["dramatiq", "app.worker"]
    healthcheck:
      disable: true

  scheduler:
    build:
      context: ./backend
    environment: *backend-environment
    depends_on:
      migrate:
        condition: service_completed_successfully
      redis:
        condition: service_healthy
    command: ["python", "-m", "app.jobs.scheduler"]
    healthcheck:
      disable: true
`;
}
