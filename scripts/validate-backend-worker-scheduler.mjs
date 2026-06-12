#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

if (isMainModule(import.meta.url)) {
  const errors = validateBackendWorkerScheduler({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`backend_worker_scheduler_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("backend_worker_scheduler_ok");
}

export function validateBackendWorkerScheduler({ root }) {
  const workerPath = resolve(root, "backend", "app", "worker.py");
  const schedulerPath = resolve(root, "backend", "app", "jobs", "scheduler.py");
  const composePath = resolve(root, "docker-compose.yml");
  const errors = [];

  if (!existsSync(workerPath)) {
    errors.push("backend/app/worker.py is required.");
  }
  if (!existsSync(schedulerPath)) {
    errors.push("backend/app/jobs/scheduler.py is required.");
  }
  if (!existsSync(composePath)) {
    errors.push("docker-compose.yml is required.");
  }
  if (errors.length > 0) {
    return errors;
  }

  return [
    ...validateWorkerText(readFileSync(workerPath, "utf8")),
    ...validateSchedulerText(readFileSync(schedulerPath, "utf8")),
    ...validateComposeWorkerSchedulerText(readFileSync(composePath, "utf8"))
  ];
}

export function validateWorkerText(text) {
  const errors = [];
  if (!/from\s+app\.core\s+import\s+tasks\s+as\s+tasks\b/.test(text)) {
    errors.push("backend worker must import app.core.tasks so Dramatiq broker setup runs.");
  }
  if (
    !/from\s+app\.jobs\s+import\s*\([\s\S]*cleanup_events[\s\S]*compute_trending[\s\S]*enrich_places[\s\S]*refresh_places[\s\S]*\)/.test(
      text
    )
  ) {
    errors.push("backend worker must import cleanup, trending, enrichment, and provider-refresh job modules.");
  }
  return errors;
}

export function validateSchedulerText(text) {
  const errors = [];

  if (!/from\s+app\.core\s+import\s+tasks\s+as\s+tasks\b/.test(text)) {
    errors.push("backend scheduler must import app.core.tasks so scheduled sends use the configured broker.");
  }
  if (
    !/@dataclass\(frozen\s*=\s*True\)[\s\S]*class\s+ScheduledJob:[\s\S]*name:\s*str[\s\S]*interval_seconds:\s*int[\s\S]*enqueue:\s*Callable\[\[\],\s*object\]/.test(
      text
    )
  ) {
    errors.push("backend scheduler must define immutable ScheduledJob entries with name, interval, and enqueue callback.");
  }
  if (
    !/name\s*=\s*["']compute_trending_scores["'][\s\S]*interval_seconds\s*=\s*settings\.trending_refresh_interval_minutes\s*\*\s*60[\s\S]*enqueue\s*=\s*compute_trending_scores\.send/.test(
      text
    )
  ) {
    errors.push("backend scheduler must enqueue trending computation on the configured interval.");
  }
  if (
    !/name\s*=\s*["']cleanup_old_events["'][\s\S]*interval_seconds\s*=\s*settings\.analytics_cleanup_interval_minutes\s*\*\s*60[\s\S]*enqueue\s*=\s*cleanup_old_events\.send/.test(
      text
    )
  ) {
    errors.push("backend scheduler must enqueue analytics cleanup on the configured interval.");
  }
  if (
    !/if\s+settings\.google_places_api_key\s+is\s+not\s+None:[\s\S]*name\s*=\s*["']refresh_stale_google_places["'][\s\S]*interval_seconds\s*=\s*settings\.provider_refresh_interval_minutes\s*\*\s*60[\s\S]*enqueue\s*=\s*refresh_stale_google_places\.send/.test(
      text
    )
  ) {
    errors.push("backend scheduler must enqueue provider refresh only when Google Places is configured.");
  }
  if (
    !/jobs\s*=\s*scheduled_jobs\(get_settings\(\)\)[\s\S]*next_runs\s*=\s*\{\s*job\.name:\s*0\.0\s+for\s+job\s+in\s+jobs\s*\}[\s\S]*while\s+True:/.test(
      text
    )
  ) {
    errors.push("backend scheduler must initialize due jobs from runtime settings and run continuously.");
  }
  if (
    !/try:[\s\S]*job\.enqueue\(\)[\s\S]*logger\.info\(\s*["']scheduled_job_enqueued["']/.test(text) ||
    !/except\s+Exception\s+as\s+exc:\s*(?:#.*)?[\s\S]*logger\.warning\(\s*["']scheduled_job_enqueue_failed["'](?:(?!next_runs\[job\.name\])[\s\S])*error_type\s*=\s*type\(exc\)\.__name__/.test(text) ||
    !/next_runs\[job\.name\]\s*=\s*now\s*\+\s*job\.interval_seconds/.test(text)
  ) {
    errors.push("backend scheduler must log typed enqueue failures and advance the next run instead of crashing or hot-looping.");
  }
  if (
    !/def\s+next_sleep_seconds\([\s\S]*if\s+not\s+jobs:[\s\S]*return\s+60\.0[\s\S]*min\(max\(1\.0,\s*next_runs\.get\(job\.name,\s*now\)\s*-\s*now\)\s+for\s+job\s+in\s+jobs\)[\s\S]*return\s+min\(60\.0,\s*due_in\)/.test(
      text
    )
  ) {
    errors.push("backend scheduler sleep calculation must avoid hot loops and cap idle sleep at 60 seconds.");
  }

  return errors;
}

export function validateComposeWorkerSchedulerText(text) {
  const errors = [];
  const worker = extractServiceBlock(text, "worker");
  const scheduler = extractServiceBlock(text, "scheduler");

  if (!worker) {
    errors.push("docker-compose.yml services.worker must be defined.");
  } else {
    if (!/build:\s*\r?\n\s+context:\s*\.\/backend/.test(worker)) {
      errors.push("docker-compose.yml services.worker must build from ./backend.");
    }
    if (!/environment:\s*\*backend-environment/.test(worker)) {
      errors.push("docker-compose.yml services.worker must use the backend environment.");
    }
    if (!/migrate:[\s\S]*condition:\s*service_completed_successfully/.test(worker)) {
      errors.push("docker-compose.yml services.worker must wait for migrations to complete.");
    }
    if (!/redis:[\s\S]*condition:\s*service_healthy/.test(worker)) {
      errors.push("docker-compose.yml services.worker must wait for healthy Redis.");
    }
    if (!/command:\s*\[\s*["']dramatiq["']\s*,\s*["']app\.worker["']\s*\]/.test(worker)) {
      errors.push("docker-compose.yml services.worker must run dramatiq app.worker.");
    }
    if (!/healthcheck:\s*\r?\n\s+disable:\s*true/.test(worker)) {
      errors.push("docker-compose.yml services.worker must explicitly disable container healthcheck.");
    }
  }

  if (!scheduler) {
    errors.push("docker-compose.yml services.scheduler must be defined.");
  } else {
    if (!/build:\s*\r?\n\s+context:\s*\.\/backend/.test(scheduler)) {
      errors.push("docker-compose.yml services.scheduler must build from ./backend.");
    }
    if (!/environment:\s*\*backend-environment/.test(scheduler)) {
      errors.push("docker-compose.yml services.scheduler must use the backend environment.");
    }
    if (!/migrate:[\s\S]*condition:\s*service_completed_successfully/.test(scheduler)) {
      errors.push("docker-compose.yml services.scheduler must wait for migrations to complete.");
    }
    if (!/redis:[\s\S]*condition:\s*service_healthy/.test(scheduler)) {
      errors.push("docker-compose.yml services.scheduler must wait for healthy Redis.");
    }
    if (!/command:\s*\[\s*["']python["']\s*,\s*["']-m["']\s*,\s*["']app\.jobs\.scheduler["']\s*\]/.test(scheduler)) {
      errors.push("docker-compose.yml services.scheduler must run python -m app.jobs.scheduler.");
    }
    if (!/healthcheck:\s*\r?\n\s+disable:\s*true/.test(scheduler)) {
      errors.push("docker-compose.yml services.scheduler must explicitly disable container healthcheck.");
    }
  }

  return errors;
}

function extractServiceBlock(text, service) {
  const lines = text.split(/\r?\n/);
  const header = new RegExp(`^  ${escapeRegExp(service)}:\\s*(?:#.*)?$`);
  const start = lines.findIndex((line) => header.test(line));
  if (start < 0) {
    return "";
  }
  let end = lines.length;
  for (let index = start + 1; index < lines.length; index += 1) {
    if (/^  [A-Za-z0-9_-]+:\s*(?:#.*)?$/.test(lines[index])) {
      end = index;
      break;
    }
  }
  return lines.slice(start, end).join("\n");
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
