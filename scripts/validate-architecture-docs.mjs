#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REQUIRED_HEADINGS = [
  "# Architecture",
  "## Runtime Components",
  "## Data Flow",
  "## Provider Policy",
  "## AI Policy"
];

const REQUIRED_PHRASES = [
  "Expo Router",
  "React Native",
  "TypeScript",
  "TanStack Query",
  "Zustand",
  "Zod",
  "SecureStore",
  "MMKV",
  "FastAPI",
  "SQLAlchemy 2 async",
  "PostgreSQL/PostGIS",
  "Redis",
  "Alembic",
  "JWT auth",
  "rate limiting",
  "Sentry/OpenTelemetry",
  "TanStack Router",
  "Dramatiq Redis actors",
  "POST /discovery/nearby",
  "Google Places",
  "Deterministic ranking",
  "explainable recommendation reasons",
  "POST /events/place",
  "`/admin/*` endpoints",
  "real providers",
  "internal curated layer",
  "persisted in PostgreSQL",
  "does not include a fake provider",
  "hardcoded production place lists",
  "retrieved provider/internal facts",
  "JSON schema",
  "Pydantic validation",
  "OPENAI_API_KEY",
  "core discovery product continues"
];

if (isMainModule(import.meta.url)) {
  const errors = validateArchitectureDocs({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`architecture_docs_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("architecture_docs_ok");
}

export function validateArchitectureDocs({ root }) {
  const architecturePath = resolve(root, "docs", "architecture.md");
  if (!existsSync(architecturePath)) {
    return ["docs/architecture.md is required."];
  }

  return validateArchitectureDocsText(readFileSync(architecturePath, "utf8"));
}

export function validateArchitectureDocsText(text) {
  const errors = [];

  for (const heading of REQUIRED_HEADINGS) {
    if (!text.includes(heading)) {
      errors.push(`architecture docs must include ${heading}.`);
    }
  }

  for (const phrase of REQUIRED_PHRASES) {
    if (!text.includes(phrase)) {
      errors.push(`architecture docs must mention "${phrase}".`);
    }
  }

  if (!/\bProvider Policy\b[\s\S]*\breal providers\b[\s\S]*\binternal curated layer\b[\s\S]*\bdoes not include a fake provider\b/i.test(text)) {
    errors.push("architecture docs must keep real-provider and no-fake-provider policy together.");
  }
  if (!/\bAI Policy\b[\s\S]*\bretrieved provider\/internal facts\b[\s\S]*\bJSON schema\b[\s\S]*\bPydantic validation\b/i.test(text)) {
    errors.push("architecture docs must keep retrieval-grounded structured AI validation policy together.");
  }

  return errors;
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
