import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  validateReleaseRunbook,
  validateReleaseRunbookText
} from "./validate-release-runbook.mjs";

test("accepts a complete release runbook", () => {
  assert.deepEqual(validateReleaseRunbookText(validRunbook()), []);
});

test("rejects missing release controls and commands", () => {
  const runbook = validRunbook()
    .replace("## Rollback Procedure\n", "")
    .replace("node scripts/validate-backend-readiness.mjs\n", "")
    .replace("node scripts/validate-ignore-policy.mjs\n", "")
    .replace("node scripts/validate-architecture-docs.mjs\n", "")
    .replace("node scripts/validate-privacy-security-docs.mjs\n", "")
    .replace("node scripts/validate-readme.mjs\n", "")
    .replace("node scripts/validate-deployment-docs.mjs\n", "")
    .replace("node scripts/validate-verification-docs.mjs\n", "")
    .replace("node scripts/validate-production-readiness-audit.mjs\n", "")
    .replace("node scripts/validate-ci-workflow.mjs\n", "")
    .replace("node scripts/validate-release-gate-coverage.mjs\n", "")
    .replace("node scripts/validate-pr-template.mjs\n", "")
    .replace("node scripts/validate-backend-worker-scheduler.mjs\n", "")
    .replace("node scripts/validate-backend-migration-schema.mjs\n", "")
    .replace("node scripts/validate-api-contract.mjs\n", "")
    .replace("node scripts/validate-discovery-ranking-contract.mjs\n", "")
    .replace("node scripts/validate-itinerary-contract.mjs\n", "")
    .replace("node scripts/validate-mobile-ui-formatters.mjs\n", "")
    .replace("node scripts/validate-admin-ui-schemas.mjs\n", "")
    .replace("node scripts/validate-backend-authz-contract.mjs\n", "")
    .replace("node scripts/validate-backend-rate-limit-contract.mjs\n", "")
    .replace("node scripts/validate-backend-request-limits.mjs\n", "")
    .replace("node scripts/validate-backend-route-responses.mjs\n", "")
    .replace("node scripts/validate-backend-schema-contract.mjs\n", "")
    .replace("node scripts/validate-zod-strict-schemas.mjs\n", "")
    .replace("node scripts/validate-backend-security-headers.mjs\n", "")
    .replace("node scripts/validate-backend-release-config.mjs\n", "")
    .replace("node scripts/validate-compose-runtime.mjs\n", "")
    .replace("node scripts/validate-observability-contract.mjs\n", "")
    .replace("node scripts/validate-analytics-contract.mjs\n", "")
    .replace("node scripts/validate-privacy-contract.mjs\n", "")
    .replace("node scripts/validate-preferences-contract.mjs\n", "")
    .replace("node scripts/validate-ai-contract.mjs\n", "")
    .replace("node scripts/validate-provider-contract.mjs\n", "")
    .replace("node scripts/validate-place-report-contract.mjs\n", "")
    .replace("node scripts/validate-mobile-release-config.mjs\n", "")
    .replace("node scripts/run-release-gates.mjs\n", "")
    .replace("places-admin smoke-ai --confirm-paid-call\n", "")
    .replace("approval owner", "approver")
    .replace("Frontend API origin", "frontend backend URL")
    .replace("invalid-UTF-8 JSON", "invalid JSON");

  assert.deepEqual(validateReleaseRunbookText(runbook), [
    "production release runbook must include ## Rollback Procedure.",
    "production release runbook must include `node scripts/validate-ignore-policy.mjs`.",
    "production release runbook must include `node scripts/validate-architecture-docs.mjs`.",
    "production release runbook must include `node scripts/validate-privacy-security-docs.mjs`.",
    "production release runbook must include `node scripts/validate-readme.mjs`.",
    "production release runbook must include `node scripts/validate-deployment-docs.mjs`.",
    "production release runbook must include `node scripts/validate-verification-docs.mjs`.",
    "production release runbook must include `node scripts/validate-production-readiness-audit.mjs`.",
    "production release runbook must include `node scripts/validate-ci-workflow.mjs`.",
    "production release runbook must include `node scripts/validate-release-gate-coverage.mjs`.",
    "production release runbook must include `node scripts/validate-pr-template.mjs`.",
    "production release runbook must include `node scripts/validate-backend-readiness.mjs`.",
    "production release runbook must include `node scripts/validate-backend-worker-scheduler.mjs`.",
    "production release runbook must include `node scripts/validate-backend-migration-schema.mjs`.",
    "production release runbook must include `node scripts/validate-api-contract.mjs`.",
    "production release runbook must include `node scripts/validate-discovery-ranking-contract.mjs`.",
    "production release runbook must include `node scripts/validate-itinerary-contract.mjs`.",
    "production release runbook must include `node scripts/validate-mobile-ui-formatters.mjs`.",
    "production release runbook must include `node scripts/validate-admin-ui-schemas.mjs`.",
    "production release runbook must include `node scripts/validate-backend-authz-contract.mjs`.",
    "production release runbook must include `node scripts/validate-backend-rate-limit-contract.mjs`.",
    "production release runbook must include `node scripts/validate-backend-request-limits.mjs`.",
    "production release runbook must include `node scripts/validate-backend-route-responses.mjs`.",
    "production release runbook must include `node scripts/validate-backend-schema-contract.mjs`.",
    "production release runbook must include `node scripts/validate-zod-strict-schemas.mjs`.",
    "production release runbook must include `node scripts/validate-backend-security-headers.mjs`.",
    "production release runbook must include `node scripts/validate-backend-release-config.mjs`.",
    "production release runbook must include `node scripts/validate-compose-runtime.mjs`.",
    "production release runbook must include `node scripts/validate-observability-contract.mjs`.",
    "production release runbook must include `node scripts/validate-analytics-contract.mjs`.",
    "production release runbook must include `node scripts/validate-privacy-contract.mjs`.",
    "production release runbook must include `node scripts/validate-preferences-contract.mjs`.",
    "production release runbook must include `node scripts/validate-ai-contract.mjs`.",
    "production release runbook must include `node scripts/validate-provider-contract.mjs`.",
    "production release runbook must include `node scripts/validate-place-report-contract.mjs`.",
    "production release runbook must include `node scripts/validate-mobile-release-config.mjs`.",
    "production release runbook must include `node scripts/run-release-gates.mjs`.",
    "production release runbook must include `places-admin smoke-ai --confirm-paid-call`.",
    "production release runbook must mention approval owner.",
    "production release runbook must mention Frontend API origin.",
    "production release runbook must mention invalid-UTF-8 JSON."
  ]);
});

test("rejects rollback text without database restore handling", () => {
  const runbook = validRunbook().replace(
    "restore the verified database backup",
    "use the reviewed rollback script"
  );

  assert.deepEqual(validateReleaseRunbookText(runbook), [
    "production release runbook must describe database backup restore during rollback."
  ]);
});

test("rejects release gate commands hidden behind extra arguments", () => {
  const runbook = validRunbook().replace(
    "node scripts/run-release-gates.mjs\n",
    "node scripts/run-release-gates.mjs --skip-lockfiles\n"
  );

  assert.deepEqual(validateReleaseRunbookText(runbook), [
    "production release runbook must include `node scripts/run-release-gates.mjs`."
  ]);
});

test("rejects runbooks without app quality and build command evidence", () => {
  const runbook = validRunbook()
    .replace("ruff format --check .\n", "")
    .replace("python -m compileall app tests migrations\n", "")
    .replace("npm run format:check\n", "")
    .replace("npm run typecheck\n", "")
    .replace("npm run build\n", "");

  assert.deepEqual(validateReleaseRunbookText(runbook), [
    "production release runbook must include `ruff format --check .`.",
    "production release runbook must include `python -m compileall app tests migrations`.",
    "production release runbook must include `npm run format:check`.",
    "production release runbook must include `npm run typecheck`.",
    "production release runbook must include `npm run build`."
  ]);
});

test("rejects runbook quality commands hidden behind extra arguments", () => {
  const runbook = validRunbook()
    .replace("mypy app\n", "mypy app --ignore-missing-imports\n")
    .replace("npm test\n", "npm test -- --watch\n");

  assert.deepEqual(validateReleaseRunbookText(runbook), [
    "production release runbook must include `mypy app`.",
    "production release runbook must include `npm test`."
  ]);
});

test("rejects runbooks without launch-city smoke evidence", () => {
  const runbook = validRunbook()
    .replace(
      "Record release owner, approval owner, rollback owner, EAS update channel,\n" +
        "Frontend API origin,\n" +
        "launch-city list, smoke coordinates, approved SMOKE_MIN_RESULTS threshold,\n" +
        "city-quality reviewer, Sentry, OpenTelemetry, provider quotas, and Google Places status.\n",
      "Record release owner, approval owner, rollback owner, EAS update channel,\n" +
        "Sentry, OpenTelemetry, provider quotas, and Google Places status.\n"
    )
    .replace(
      "Run the launch-city smoke with explicit coordinates and the approved\n" +
        "minimum result threshold.\n\n" +
        "SMOKE_LATITUDE=32.0853\n" +
        "SMOKE_LONGITUDE=34.7818\n" +
        "SMOKE_MIN_RESULTS=10\n" +
        "node scripts/smoke-production-release.mjs\n\n" +
        "Do not promote if results are missing ranking scores, recommendation reasons,\n" +
        "or invalid-UTF-8 JSON responses.\n\n" +
        "For empty or freshly reset launch-city data, set\n" +
        "SMOKE_REQUIRE_PROVIDER_REFRESH=true to prove provider-backed Google Places discovery.\n",
      "node scripts/smoke-production-release.mjs\n"
    )
    .replace(
      "Archive launch-city quality review notes, smoke output, backup id, and rollback decision.",
      "Archive smoke output, backup id, and rollback decision."
    );

  assert.deepEqual(validateReleaseRunbookText(runbook), [
    "production release runbook must include `SMOKE_LATITUDE`.",
    "production release runbook must include `SMOKE_LONGITUDE`.",
    "production release runbook must include `SMOKE_MIN_RESULTS`.",
    "production release runbook must include `SMOKE_REQUIRE_PROVIDER_REFRESH`.",
    "production release runbook must mention Frontend API origin.",
    "production release runbook must mention invalid-UTF-8 JSON.",
    "production release runbook must tie launch-city smoke tests to explicit coordinates.",
    "production release runbook must set an approved launch-city minimum discovery result threshold.",
    "production release runbook must require provider-backed launch-city smoke evidence when data is empty or freshly reset.",
    "production release runbook must make missing discovery ranking scores and recommendation reasons release-blocking.",
    "production release runbook must archive launch-city quality-review evidence."
  ]);
});

test("validates runbook from a root directory", () => {
  const root = mkdtempSync(join(tmpdir(), "places-release-runbook-"));
  mkdirSync(join(root, "docs", "runbooks"), { recursive: true });
  writeFileSync(join(root, "docs", "runbooks", "production-release.md"), validRunbook());

  assert.deepEqual(validateReleaseRunbook({ root }), []);
});

function validRunbook() {
  return `# Production Release Runbook

## Release Inputs

Record release owner, approval owner, rollback owner, EAS update channel,
Frontend API origin,
launch-city list, smoke coordinates, approved SMOKE_MIN_RESULTS threshold,
city-quality reviewer, Sentry, OpenTelemetry, provider quotas, and Google Places status.

## Pre-Release Verification

node scripts/validate-backend-lockfiles.mjs
node scripts/validate-frontend-lockfiles.mjs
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
node scripts/validate-dockerfiles.mjs
node scripts/validate-docker-contexts.mjs
node scripts/validate-compose-security.mjs
node scripts/validate-admin-nginx-config.mjs
node scripts/validate-mobile-release-config.mjs
node scripts/validate-static-architecture.mjs
node scripts/run-release-gates.mjs

Do not pass \`--skip-lockfiles\` during release approval.

ruff format --check .
ruff check .
mypy app
python -m compileall app tests migrations
alembic upgrade head
pytest
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build

Confirm database backup before migration.

## Deployment Sequence

alembic upgrade head

## Smoke Tests

Run the launch-city smoke with explicit coordinates and the approved
minimum result threshold.

SMOKE_LATITUDE=32.0853
SMOKE_LONGITUDE=34.7818
SMOKE_MIN_RESULTS=10
node scripts/smoke-production-release.mjs

Do not promote if results are missing ranking scores, recommendation reasons,
or invalid-UTF-8 JSON responses.

For empty or freshly reset launch-city data, set
SMOKE_REQUIRE_PROVIDER_REFRESH=true to prove provider-backed Google Places discovery.

places-admin smoke-ai --confirm-paid-call

## Rollback Procedure

The mobile EAS update channel points to the previous release. During rollback,
restore the verified database backup before retrying smoke tests.

## Post-Release Monitoring

Watch Sentry, OpenTelemetry, provider quotas, and Google Places.

## Evidence To Archive

Archive launch-city quality review notes, smoke output, backup id, and rollback decision.
`;
}
