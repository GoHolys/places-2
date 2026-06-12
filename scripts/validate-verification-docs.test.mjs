import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { validateVerificationDocs, validateVerificationDocsText } from "./validate-verification-docs.mjs";

test("accepts complete verification documentation", () => {
  assert.deepEqual(validateVerificationDocsText(validVerificationDocs()), []);
});

test("rejects missing headings and local command evidence", () => {
  const text = validVerificationDocs()
    .replace("## Available Local Verification\n", "")
    .replace("node scripts/validate-architecture-docs.mjs\n", "")
    .replace("node scripts/validate-privacy-security-docs.mjs\n", "")
    .replace("node scripts/validate-verification-docs.mjs\n", "")
    .replace("node --test scripts/run-release-gates.test.mjs\n", "")
    .replace("node scripts/run-release-gates.mjs\n", "")
    .replace("node scripts/smoke-production-release.mjs --help\n", "")
    .replace("node scripts/validate-production-readiness-audit.mjs\n", "")
    .replace("`node --test scripts/*.test.mjs` passing 537 tests", "script tests passed");

  assert.deepEqual(validateVerificationDocsText(text), [
    "verification docs must include ## Available Local Verification.",
    "verification docs must include `node scripts/validate-verification-docs.mjs`.",
    "verification docs must include `node scripts/smoke-production-release.mjs --help`.",
    "verification docs must include `node --test scripts/run-release-gates.test.mjs`.",
    "verification docs must include `node scripts/run-release-gates.mjs`.",
    "verification docs must include `node scripts/validate-architecture-docs.mjs`.",
    "verification docs must include `node scripts/validate-privacy-security-docs.mjs`.",
    "verification docs must include `node scripts/validate-production-readiness-audit.mjs`.",
    'verification docs must mention "`node --test scripts/*.test.mjs` passing 537 tests".'
  ]);
});

test("rejects missing blocked-environment prerequisites", () => {
  const text = validVerificationDocs()
    .replace("backend/requirements.lock", "backend lock")
    .replace("mobile/package-lock.json", "mobile lock")
    .replace("`pytest` is not installed", "pytest is unavailable");

  assert.deepEqual(validateVerificationDocsText(text), [
    'verification docs must mention "backend/requirements.lock".',
    'verification docs must mention "mobile/package-lock.json".',
    'verification docs must mention "`pytest` is not installed".',
    "verification docs must keep lockfile and pytest blockers in the blocked-environment section."
  ]);
});

test("rejects missing production release requirements", () => {
  const text = validVerificationDocs()
    .replaceAll("real EAS project", "mobile project")
    .replace("real Google Places", "provider")
    .replace("real OpenAI credentials", "AI credentials");

  assert.deepEqual(validateVerificationDocsText(text), [
    'verification docs must mention "real EAS project".',
    'verification docs must mention "real Google Places".',
    'verification docs must mention "real OpenAI credentials".',
    "verification docs must keep EAS, Google Places, and OpenAI release requirements in the production-release section."
  ]);
});

test("validates verification docs from a root directory", () => {
  const root = mkdtempSync(join(tmpdir(), "places-verification-docs-"));
  mkdirSync(join(root, "docs"), { recursive: true });
  writeFileSync(join(root, "docs", "verification.md"), validVerificationDocs());

  assert.deepEqual(validateVerificationDocs({ root }), []);
});

function validVerificationDocs() {
  return `# Verification

## Available Local Verification

The current dependency-free Node verification pass completed with
\`node --test scripts/*.test.mjs\` passing 537 tests and the non-blocked sweep.
node scripts/run-release-gates.mjs --skip-lockfiles returns release_gates_ok count=47.
The env contract covers origin-only frontend API base URL examples/defaults.
backend staging/production \`API_BASE_URL\` must be origin-only.
The smoke API base URL must be an origin-only HTTP(S) URL.
admin Docker build-time API URL validation is covered by the Dockerfile checks.
Production release runs use the default strict mode and must not pass --skip-lockfiles.
CI workflow validation rejects \`--skip-lockfiles\`.
CI workflow validation enforces backend/frontend quality and build gates.
CI workflow validation enforces pull_request and pushes to main.
The latest Python syntax check completed with python_ast_ok files=113.

compileall backend/app backend/tests backend/migrations
node scripts/validate-source-artifacts.mjs
docker compose --env-file .env.example config
node scripts/smoke-production-release.mjs --help
node --test scripts/smoke-production-release.test.mjs
node --test scripts/validate-frontend-lockfiles.test.mjs
node scripts/validate-frontend-lockfiles.mjs
node --test scripts/validate-backend-lockfiles.test.mjs
node scripts/validate-backend-lockfiles.mjs
node scripts/validate-mobile-release-config.mjs
node --test scripts/run-release-gates.test.mjs
node scripts/run-release-gates.mjs
node scripts/run-release-gates.mjs --skip-lockfiles
node scripts/validate-architecture-docs.mjs
node scripts/validate-privacy-security-docs.mjs
node scripts/validate-verification-docs.mjs
node scripts/validate-production-readiness-audit.mjs
node scripts/validate-ci-workflow.mjs
node scripts/validate-release-gate-coverage.mjs
places-admin smoke-ai --confirm-paid-call

The source artifact gate returns source_artifacts_ok.
Compose app services run with init: true and pids_limit: 256.

## Blocked In This Environment

backend/requirements.lock and backend/requirements-dev.lock require registry access.
mobile/package-lock.json and admin/package-lock.json require registry access.
\`pytest\` is not installed. jest\` is unavailable and vitest\` are unavailable.
The mobile app still needs a real EAS project with expo.updates.url and
expo.extra.eas.projectId.

## Required Before Production Release

Bind the app to a real EAS project, smoke test with real Google Places, and
smoke test AI with real OpenAI credentials. Configure Sentry, OpenTelemetry,
backups, and provider quotas.
`;
}
