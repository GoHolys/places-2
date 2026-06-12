import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { validateReadme, validateReadmeText } from "./validate-readme.mjs";

test("accepts a production-oriented README", () => {
  assert.deepEqual(validateReadmeText(validReadme()), []);
});

test("rejects missing headings and stale gate lists", () => {
  const readme = validReadme()
    .replace("## Deployment Notes\n", "")
    .replace("node scripts/validate-ignore-policy.mjs\n", "")
    .replace("node scripts/validate-architecture-docs.mjs\n", "")
    .replace("node scripts/validate-privacy-security-docs.mjs\n", "")
    .replace("node scripts/validate-readme.mjs\n", "")
    .replace("node scripts/validate-deployment-docs.mjs\n", "")
    .replace("node scripts/validate-verification-docs.mjs\n", "")
    .replace("node scripts/validate-production-readiness-audit.mjs\n", "")
    .replace("node scripts/validate-release-gate-coverage.mjs\n", "")
    .replace("node scripts/validate-backend-readiness.mjs\n", "")
    .replace("node scripts/validate-mobile-ui-formatters.mjs\n", "")
    .replace("node scripts/validate-admin-ui-schemas.mjs\n", "")
    .replace("node scripts/validate-backend-request-limits.mjs\n", "")
    .replace("node scripts/validate-compose-runtime.mjs\n", "")
    .replace("node scripts/run-release-gates.mjs\n", "");

  assert.deepEqual(validateReadmeText(readme), [
    "README.md must include ## Deployment Notes.",
    "README.md must include `node scripts/validate-ignore-policy.mjs`.",
    "README.md must include `node scripts/validate-architecture-docs.mjs`.",
    "README.md must include `node scripts/validate-privacy-security-docs.mjs`.",
    "README.md must include `node scripts/validate-readme.mjs`.",
    "README.md must include `node scripts/validate-deployment-docs.mjs`.",
    "README.md must include `node scripts/validate-verification-docs.mjs`.",
    "README.md must include `node scripts/validate-production-readiness-audit.mjs`.",
    "README.md must include `node scripts/validate-release-gate-coverage.mjs`.",
    "README.md must include `node scripts/validate-backend-readiness.mjs`.",
    "README.md must include `node scripts/validate-mobile-ui-formatters.mjs`.",
    "README.md must include `node scripts/validate-admin-ui-schemas.mjs`.",
    "README.md must include `node scripts/validate-backend-request-limits.mjs`.",
    "README.md must include `node scripts/validate-compose-runtime.mjs`.",
    "README.md must include `node scripts/run-release-gates.mjs`."
  ]);
});

test("rejects missing lockfile and production runtime prerequisites", () => {
  const readme = validReadme()
    .replace("backend/requirements.lock", "backend lock")
    .replace("mobile/package-lock.json", "mobile lock")
    .replace("Google Places API key", "provider key")
    .replace("public HTTPS origins with no path prefix", "frontend backend URLs")
    .replace("Backend `API_BASE_URL`", "Backend API URL")
    .replace("valid UTF-8 bytes", "valid response bytes")
    .replace("The app intentionally does not ship mock production providers or in-memory persistence.", "");

  assert.deepEqual(validateReadmeText(readme), [
    'README.md must mention "backend/requirements.lock".',
    'README.md must mention "mobile/package-lock.json".',
    'README.md must mention "Google Places API key".',
    'README.md must mention "The app intentionally does not ship mock production providers or in-memory persistence.".',
    'README.md must mention "public HTTPS origins with no path prefix".',
    'README.md must mention "Backend `API_BASE_URL`".',
    'README.md must mention "valid UTF-8 bytes".'
  ]);
});

test("rejects missing local quality and build commands", () => {
  const readme = validReadme()
    .replace("ruff format --check .\n", "")
    .replace("python -m compileall app tests migrations\n", "")
    .replace("alembic upgrade head\n", "")
    .replace("npm.cmd run format:check\n", "")
    .replace("npm.cmd run build\n", "");

  assert.deepEqual(validateReadmeText(readme), [
    "README.md must include `ruff format --check .`.",
    "README.md must include `python -m compileall app tests migrations`.",
    "README.md must include `alembic upgrade head`.",
    "README.md must include `npm.cmd run format:check`.",
    "README.md must include `npm.cmd run build`."
  ]);
});

test("rejects release gate commands hidden behind extra arguments", () => {
  const readme = validReadme().replace(
    "node scripts/run-release-gates.mjs\n",
    "node scripts/run-release-gates.mjs --skip-lockfiles\n"
  );

  assert.deepEqual(validateReadmeText(readme), [
    "README.md must include `node scripts/run-release-gates.mjs`."
  ]);
});

test("rejects local quality commands hidden behind extra arguments", () => {
  const readme = validReadme()
    .replace("pytest\n", "pytest --ignore tests\n")
    .replace("npm.cmd run build\n", "npm.cmd run build -- --mode development\n");

  assert.deepEqual(validateReadmeText(readme), [
    "README.md must include `pytest`.",
    "README.md must include `npm.cmd run build`."
  ]);
});

test("rejects missing documentation links", () => {
  const readme = validReadme().replace("- [Verification](docs/verification.md)\n", "");

  assert.deepEqual(validateReadmeText(readme), [
    "README.md must link [Verification](docs/verification.md)."
  ]);
});

test("validates README from a root directory", () => {
  const root = mkdtempSync(join(tmpdir(), "places-readme-"));
  writeFileSync(join(root, "README.md"), validReadme());

  assert.deepEqual(validateReadme({ root }), []);
});

function validReadme() {
  return `# Smart Tourist Discovery

Production-oriented monorepo for a tourist discovery app: FastAPI backend, Expo
mobile app, React admin dashboard, PostgreSQL/PostGIS persistence, Redis
caching, provider integrations, deterministic ranking, analytics, moderation,
and observability hooks.

## Apps

- \`backend/\` - FastAPI API.
- \`mobile/\` - Expo Router React Native app.
- \`admin/\` - React admin dashboard.

## Local Services

\`\`\`powershell
node scripts/validate-backend-lockfiles.mjs
node scripts/validate-frontend-lockfiles.mjs
node scripts/validate-source-artifacts.mjs
node scripts/validate-ignore-policy.mjs
node scripts/validate-architecture-docs.mjs
node scripts/validate-privacy-security-docs.mjs
node scripts/validate-readme.mjs
node scripts/validate-deployment-docs.mjs
node scripts/validate-verification-docs.mjs
node scripts/validate-production-readiness-audit.mjs
node scripts/validate-dependabot-config.mjs
node scripts/validate-codeql-workflow.mjs
node scripts/validate-ci-workflow.mjs
node scripts/validate-release-runbook.mjs
node scripts/validate-release-gate-coverage.mjs
node scripts/validate-pr-template.mjs
node scripts/validate-runtime-manifests.mjs
node scripts/validate-backend-readiness.mjs
node scripts/validate-backend-worker-scheduler.mjs
node scripts/validate-backend-migration-schema.mjs
node scripts/validate-api-contract.mjs
node scripts/validate-discovery-ranking-contract.mjs
node scripts/validate-itinerary-contract.mjs
node scripts/validate-mobile-ui-formatters.mjs
node scripts/validate-admin-ui-schemas.mjs
node scripts/validate-backend-authz-contract.mjs
node scripts/validate-backend-rate-limit-contract.mjs
node scripts/validate-backend-request-limits.mjs
node scripts/validate-backend-route-responses.mjs
node scripts/validate-backend-schema-contract.mjs
node scripts/validate-zod-strict-schemas.mjs
node scripts/validate-backend-security-headers.mjs
node scripts/validate-backend-release-config.mjs
node scripts/validate-compose-runtime.mjs
node scripts/validate-observability-contract.mjs
node scripts/validate-analytics-contract.mjs
node scripts/validate-privacy-contract.mjs
node scripts/validate-preferences-contract.mjs
node scripts/validate-ai-contract.mjs
node scripts/validate-provider-contract.mjs
node scripts/validate-place-report-contract.mjs
node scripts/validate-secret-hygiene.mjs
node scripts/validate-env-contract.mjs
node scripts/validate-admin-nginx-config.mjs
node scripts/validate-dockerfiles.mjs
node scripts/validate-docker-contexts.mjs
node scripts/validate-compose-security.mjs
node scripts/validate-mobile-release-config.mjs
node scripts/validate-static-architecture.mjs
node scripts/run-release-gates.mjs
docker compose up --build
\`\`\`

The lockfile validators require \`backend/requirements.lock\`,
\`backend/requirements-dev.lock\`, \`mobile/package-lock.json\`, and
\`admin/package-lock.json\`. Generate and commit those files before using \`npm ci\`.
Use \`--skip-lockfiles\` only for local non-lockfile sweeps; do not use that option for production release approval.

Compose services use \`init: true\`, \`pids_limit: 256\`, read-only root filesystems,
\`no-new-privileges:true\`, and dropped Linux capabilities.

## Required Runtime Configuration

Staging and production paths require real external services:

- PostgreSQL/PostGIS
- Redis
- Google Places API key
- OpenAI API key
- Sentry DSNs

The app intentionally does not ship mock production providers or in-memory persistence.
Backend \`API_BASE_URL\` and frontend API base URLs must be public HTTPS origins with no path prefix.

## Backend Checks

\`\`\`powershell
ruff format --check .
ruff check .
mypy app
python -m compileall app tests migrations
alembic upgrade head
pytest
\`\`\`

## Frontend Checks

\`\`\`powershell
npm.cmd ci
npm.cmd run format:check
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run build
\`\`\`

## Deployment Notes

This repository contains deployable application code, but real staging/production environments require managed infrastructure provisioning.

\`\`\`powershell
node scripts/smoke-production-release.mjs
places-admin smoke-ai --confirm-paid-call
\`\`\`

The smoke gate requires JSON content types and valid UTF-8 bytes.

## Docs

- [Architecture](docs/architecture.md)
- [Privacy and security](docs/privacy-security.md)
- [Deployment](docs/deployment.md)
- [Production release runbook](docs/runbooks/production-release.md)
- [Verification](docs/verification.md)
- [Production readiness audit](docs/production-readiness-audit.md)
`;
}
