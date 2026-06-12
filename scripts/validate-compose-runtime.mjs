#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { extractServiceBlock, extractTopLevelBlock, hasListPath, hasScalarValue } from "./validate-compose-security.mjs";

if (isMainModule(import.meta.url)) {
  const errors = validateComposeRuntime({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`compose_runtime_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("compose_runtime_ok");
}

export function validateComposeRuntime({ root }) {
  const composePath = resolve(root, "docker-compose.yml");
  if (!existsSync(composePath)) {
    return ["docker-compose.yml is required."];
  }
  return validateComposeRuntimeText(readFileSync(composePath, "utf8"));
}

export function validateComposeRuntimeText(text) {
  const errors = [];
  const services = extractTopLevelBlock(text, "services");
  if (services === null) {
    return ["docker-compose.yml must define services."];
  }

  validatePostgres(errors, services);
  validateRedis(errors, services);
  validateMigrate(errors, services);
  validateBackend(errors, services);
  validateAdmin(errors, services);
  validateVolumes(errors, text);

  return errors;
}

function validatePostgres(errors, services) {
  const block = requiredService(errors, services, "postgres");
  if (block === null) {
    return;
  }
  if (!hasScalarValue(block, "image", "postgis/postgis:16-3.5")) {
    errors.push("docker-compose.yml services.postgres must use postgis/postgis:16-3.5.");
  }
  requireText(errors, block, /POSTGRES_USER:\s*places/, "docker-compose.yml services.postgres must set POSTGRES_USER.");
  requireText(errors, block, /POSTGRES_DB:\s*places/, "docker-compose.yml services.postgres must set POSTGRES_DB.");
  requireText(errors, block, /-\s*["']?5432:5432["']?/, "docker-compose.yml services.postgres must expose local port 5432.");
  if (!hasListPath(block, "volumes", "postgres-data")) {
    errors.push("docker-compose.yml services.postgres must persist data in postgres-data.");
  }
  requireText(errors, block, /pg_isready\s+-U\s+places\s+-d\s+places/, "docker-compose.yml services.postgres must healthcheck the places database.");
}

function validateRedis(errors, services) {
  const block = requiredService(errors, services, "redis");
  if (block === null) {
    return;
  }
  if (!hasScalarValue(block, "image", "redis:7.4-alpine")) {
    errors.push("docker-compose.yml services.redis must use redis:7.4-alpine.");
  }
  requireText(errors, block, /command:\s*\[\s*["']redis-server["']\s*,\s*["']--appendonly["']\s*,\s*["']yes["']\s*\]/, "docker-compose.yml services.redis must enable appendonly persistence.");
  requireText(errors, block, /-\s*["']?6379:6379["']?/, "docker-compose.yml services.redis must expose local port 6379.");
  if (!hasListPath(block, "volumes", "redis-data")) {
    errors.push("docker-compose.yml services.redis must persist data in redis-data.");
  }
  requireText(errors, block, /redis-cli["']?\s*,\s*["']ping/i, "docker-compose.yml services.redis must healthcheck redis-cli ping.");
}

function validateMigrate(errors, services) {
  const block = requiredService(errors, services, "migrate");
  if (block === null) {
    return;
  }
  requireBackendBuild(errors, block, "migrate");
  requireBackendEnvironment(errors, block, "migrate");
  requireText(errors, block, /postgres:[\s\S]*condition:\s*service_healthy/, "docker-compose.yml services.migrate must wait for healthy Postgres.");
  requireText(errors, block, /command:\s*\[\s*["']alembic["']\s*,\s*["']upgrade["']\s*,\s*["']head["']\s*\]/, "docker-compose.yml services.migrate must run alembic upgrade head.");
  if (!hasScalarValue(block, "restart", "no")) {
    errors.push('docker-compose.yml services.migrate must set restart: "no".');
  }
  requireDisabledHealthcheck(errors, block, "migrate");
}

function validateBackend(errors, services) {
  const block = requiredService(errors, services, "backend");
  if (block === null) {
    return;
  }
  requireBackendBuild(errors, block, "backend");
  requireBackendEnvironment(errors, block, "backend");
  requireText(errors, block, /migrate:[\s\S]*condition:\s*service_completed_successfully/, "docker-compose.yml services.backend must wait for successful migrations.");
  requireText(errors, block, /redis:[\s\S]*condition:\s*service_healthy/, "docker-compose.yml services.backend must wait for healthy Redis.");
  requireText(errors, block, /-\s*["']?8000:8000["']?/, "docker-compose.yml services.backend must expose API port 8000.");
  requireText(errors, block, /command:\s*\[\s*["']uvicorn["']\s*,\s*["']app\.main:create_app["']\s*,\s*["']--factory["']\s*,\s*["']--host["']\s*,\s*["']0\.0\.0\.0["']\s*,\s*["']--port["']\s*,\s*["']8000["']\s*\]/, "docker-compose.yml services.backend must run the FastAPI app factory on port 8000.");
  requireText(errors, block, /curl["']?\s*,\s*["']-f["']\s*,\s*["']http:\/\/localhost:8000\/ready["']/, "docker-compose.yml services.backend must healthcheck /ready.");
}

function validateAdmin(errors, services) {
  const block = requiredService(errors, services, "admin");
  if (block === null) {
    return;
  }
  requireText(errors, block, /build:[\s\S]*context:\s*\.\/admin/, "docker-compose.yml services.admin must build from ./admin.");
  requireText(errors, block, /VITE_API_BASE_URL:\s*\$\{VITE_API_BASE_URL:-http:\/\/localhost:8000\}/, "docker-compose.yml services.admin must pass VITE_API_BASE_URL build arg.");
  requireText(errors, block, /VITE_SENTRY_DSN:\s*\$\{VITE_SENTRY_DSN:-\}/, "docker-compose.yml services.admin must pass VITE_SENTRY_DSN build arg.");
  requireText(errors, block, /VITE_ENVIRONMENT:\s*\$\{ENVIRONMENT:-local\}/, "docker-compose.yml services.admin must pass VITE_ENVIRONMENT build arg.");
  requireText(errors, block, /backend:[\s\S]*condition:\s*service_healthy/, "docker-compose.yml services.admin must wait for healthy backend.");
  requireText(errors, block, /-\s*["']?5173:8080["']?/, "docker-compose.yml services.admin must expose local admin port 5173 to container port 8080.");
}

function validateVolumes(errors, text) {
  const volumes = extractTopLevelBlock(text, "volumes");
  if (volumes === null) {
    errors.push("docker-compose.yml must define named volumes.");
    return;
  }
  requireText(errors, volumes, /^  postgres-data:\s*$/m, "docker-compose.yml must define postgres-data volume.");
  requireText(errors, volumes, /^  redis-data:\s*$/m, "docker-compose.yml must define redis-data volume.");
}

function requiredService(errors, services, service) {
  const block = extractServiceBlock(services, service);
  if (block === null) {
    errors.push(`docker-compose.yml services.${service} must be defined.`);
  }
  return block;
}

function requireBackendBuild(errors, block, service) {
  requireText(errors, block, /build:[\s\S]*context:\s*\.\/backend/, `docker-compose.yml services.${service} must build from ./backend.`);
}

function requireBackendEnvironment(errors, block, service) {
  requireText(errors, block, /environment:\s*\*backend-environment/, `docker-compose.yml services.${service} must use the backend environment.`);
}

function requireDisabledHealthcheck(errors, block, service) {
  requireText(errors, block, /healthcheck:\s*\r?\n\s+disable:\s*true/, `docker-compose.yml services.${service} must disable healthcheck.`);
}

function requireText(errors, text, pattern, message) {
  if (!pattern.test(text)) {
    errors.push(message);
  }
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
