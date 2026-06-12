import test from "node:test";
import assert from "node:assert/strict";

import { validateComposeRuntimeText } from "./validate-compose-runtime.mjs";

test("accepts production-oriented compose runtime topology", () => {
  assert.deepEqual(validateComposeRuntimeText(composeText()), []);
});

test("rejects weakened database and cache services", () => {
  const errors = validateComposeRuntimeText(
    composeText()
      .replace("postgis/postgis:16-3.5", "postgres:16")
      .replace("pg_isready -U places -d places", "pg_isready")
      .replace('command: ["redis-server", "--appendonly", "yes"]', 'command: ["redis-server"]')
      .replace('test: ["CMD", "redis-cli", "ping"]', 'test: ["CMD", "redis-cli", "info"]')
      .replace("postgres-data:/var/lib/postgresql/data", "pgdata:/var/lib/postgresql/data")
      .replace("redis-data:/data", "cache:/data")
  );

  assert.deepEqual(errors, [
    "docker-compose.yml services.postgres must use postgis/postgis:16-3.5.",
    "docker-compose.yml services.postgres must persist data in postgres-data.",
    "docker-compose.yml services.postgres must healthcheck the places database.",
    "docker-compose.yml services.redis must enable appendonly persistence.",
    "docker-compose.yml services.redis must persist data in redis-data.",
    "docker-compose.yml services.redis must healthcheck redis-cli ping."
  ]);
});

test("rejects weakened app service ordering and commands", () => {
  const errors = validateComposeRuntimeText(
    composeText()
      .replace('command: ["alembic", "upgrade", "head"]', 'command: ["alembic", "current"]')
      .replace('restart: "no"', 'restart: "always"')
      .replace('condition: service_completed_successfully', 'condition: service_started')
      .replace('command: ["uvicorn", "app.main:create_app", "--factory", "--host", "0.0.0.0", "--port", "8000"]', 'command: ["uvicorn", "app.main:app"]')
      .replace('test: ["CMD", "curl", "-f", "http://localhost:8000/ready"]', 'test: ["CMD", "curl", "-f", "http://localhost:8000/health"]')
      .replace('condition: service_healthy\n    ports:\n      - "5173:8080"', 'condition: service_started\n    ports:\n      - "5173:80"')
  );

  assert.deepEqual(errors, [
    "docker-compose.yml services.migrate must run alembic upgrade head.",
    'docker-compose.yml services.migrate must set restart: "no".',
    "docker-compose.yml services.backend must wait for successful migrations.",
    "docker-compose.yml services.backend must run the FastAPI app factory on port 8000.",
    "docker-compose.yml services.backend must healthcheck /ready.",
    "docker-compose.yml services.admin must wait for healthy backend.",
    "docker-compose.yml services.admin must expose local admin port 5173 to container port 8080."
  ]);
});

function composeText() {
  return `
services:
  postgres:
    image: postgis/postgis:16-3.5
    environment:
      POSTGRES_USER: places
      POSTGRES_PASSWORD: places
      POSTGRES_DB: places
    ports:
      - "5432:5432"
    volumes:
      - postgres-data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U places -d places"]

  redis:
    image: redis:7.4-alpine
    command: ["redis-server", "--appendonly", "yes"]
    ports:
      - "6379:6379"
    volumes:
      - redis-data:/data
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]

  migrate:
    build:
      context: ./backend
    environment: *backend-environment
    depends_on:
      postgres:
        condition: service_healthy
    command: ["alembic", "upgrade", "head"]
    restart: "no"
    healthcheck:
      disable: true

  backend:
    build:
      context: ./backend
    environment: *backend-environment
    depends_on:
      migrate:
        condition: service_completed_successfully
      redis:
        condition: service_healthy
    ports:
      - "8000:8000"
    command: ["uvicorn", "app.main:create_app", "--factory", "--host", "0.0.0.0", "--port", "8000"]
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:8000/ready"]

  admin:
    build:
      context: ./admin
      args:
        VITE_API_BASE_URL: \${VITE_API_BASE_URL:-http://localhost:8000}
        VITE_SENTRY_DSN: \${VITE_SENTRY_DSN:-}
        VITE_ENVIRONMENT: \${ENVIRONMENT:-local}
    depends_on:
      backend:
        condition: service_healthy
    ports:
      - "5173:8080"

volumes:
  postgres-data:
  redis-data:
`;
}
