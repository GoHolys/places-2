import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { validateArchitectureDocs, validateArchitectureDocsText } from "./validate-architecture-docs.mjs";

test("accepts production architecture documentation", () => {
  assert.deepEqual(validateArchitectureDocsText(validArchitectureDocs()), []);
});

test("rejects missing headings and runtime/data-flow coverage", () => {
  const text = validArchitectureDocs()
    .replace("## Runtime Components\n", "")
    .replace("Expo Router", "mobile router")
    .replace("POST /discovery/nearby", "discovery endpoint")
    .replace("Sentry/OpenTelemetry", "monitoring");

  assert.deepEqual(validateArchitectureDocsText(text), [
    "architecture docs must include ## Runtime Components.",
    'architecture docs must mention "Expo Router".',
    'architecture docs must mention "Sentry/OpenTelemetry".',
    'architecture docs must mention "POST /discovery/nearby".'
  ]);
});

test("rejects weakened provider policy", () => {
  const text = validArchitectureDocs()
    .replace("real providers", "approved sources")
    .replace("does not include a fake provider", "uses a fallback provider");

  assert.deepEqual(validateArchitectureDocsText(text), [
    'architecture docs must mention "real providers".',
    'architecture docs must mention "does not include a fake provider".',
    "architecture docs must keep real-provider and no-fake-provider policy together."
  ]);
});

test("rejects weakened AI policy", () => {
  const text = validArchitectureDocs()
    .replace("retrieved provider/internal facts", "available context")
    .replace("Pydantic validation", "validation");

  assert.deepEqual(validateArchitectureDocsText(text), [
    'architecture docs must mention "retrieved provider/internal facts".',
    'architecture docs must mention "Pydantic validation".',
    "architecture docs must keep retrieval-grounded structured AI validation policy together."
  ]);
});

test("validates architecture docs from a root directory", () => {
  const root = mkdtempSync(join(tmpdir(), "places-architecture-docs-"));
  mkdirSync(join(root, "docs"), { recursive: true });
  writeFileSync(join(root, "docs", "architecture.md"), validArchitectureDocs());

  assert.deepEqual(validateArchitectureDocs({ root }), []);
});

function validArchitectureDocs() {
  return `# Architecture

## Runtime Components

- Mobile app: Expo Router, React Native, TypeScript, TanStack Query, Zustand, Zod,
  SecureStore, MMKV.
- Backend API: FastAPI, SQLAlchemy 2 async, PostgreSQL/PostGIS, Redis, Alembic,
  JWT auth, rate limiting, Sentry/OpenTelemetry hooks.
- Admin dashboard: React, TypeScript, Tailwind, TanStack Router.
- Workers: Dramatiq Redis actors.

## Data Flow

1. Mobile calls POST /discovery/nearby.
2. Backend calls Google Places when coverage is weak.
3. Deterministic ranking emits explainable recommendation reasons.
4. User actions are recorded through POST /events/place.
5. Admin reviews through \`/admin/*\` endpoints.

## Provider Policy

Production place data comes from real providers or the internal curated layer
persisted in PostgreSQL. The backend does not include a fake provider or
hardcoded production place lists.

## AI Policy

AI is generated only from retrieved provider/internal facts. The OpenAI response
must satisfy the JSON schema before Pydantic validation. If OPENAI_API_KEY is
not configured, the core discovery product continues.
`;
}
