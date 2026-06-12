import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  validateDeploymentDocs,
  validateDeploymentDocsText
} from "./validate-deployment-docs.mjs";

test("accepts production deployment documentation", () => {
  assert.deepEqual(validateDeploymentDocsText(validDeploymentDocs()), []);
});

test("rejects stale deployment gate lists", () => {
  const text = validDeploymentDocs()
    .replace("## Release Gates\n", "")
    .replace("node scripts/validate-architecture-docs.mjs\n", "")
    .replace("node scripts/validate-privacy-security-docs.mjs\n", "")
    .replace("node scripts/validate-deployment-docs.mjs\n", "")
    .replace("node scripts/validate-verification-docs.mjs\n", "")
    .replace("node scripts/validate-production-readiness-audit.mjs\n", "")
    .replace("node scripts/validate-release-gate-coverage.mjs\n", "")
    .replace("node scripts/validate-backend-request-limits.mjs\n", "")
    .replace("node scripts/validate-compose-runtime.mjs\n", "")
    .replace("node scripts/run-release-gates.mjs\n", "");

  assert.deepEqual(validateDeploymentDocsText(text), [
    "docs/deployment.md must include ## Release Gates.",
    "docs/deployment.md must include `node scripts/validate-architecture-docs.mjs`.",
    "docs/deployment.md must include `node scripts/validate-privacy-security-docs.mjs`.",
    "docs/deployment.md must include `node scripts/validate-deployment-docs.mjs`.",
    "docs/deployment.md must include `node scripts/validate-verification-docs.mjs`.",
    "docs/deployment.md must include `node scripts/validate-production-readiness-audit.mjs`.",
    "docs/deployment.md must include `node scripts/validate-release-gate-coverage.mjs`.",
    "docs/deployment.md must include `node scripts/validate-backend-request-limits.mjs`.",
    "docs/deployment.md must include `node scripts/validate-compose-runtime.mjs`.",
    "docs/deployment.md must include `node scripts/run-release-gates.mjs`."
  ]);
});

test("rejects missing release prerequisites", () => {
  const text = validDeploymentDocs()
    .replace("Managed Redis with TLS", "Redis service")
    .replace("`JWT_SECRET_KEY` must be random", "JWT secret")
    .replace("Bind the mobile app to its real EAS project", "Configure mobile release")
    .replace("public HTTPS origins with no path prefix", "frontend backend URLs")
    .replace("origin-only HTTPS public API/admin origins", "HTTPS public URLs")
    .replace("at least one configured frontend CORS origin", "frontend CORS")
    .replace("database backup", "snapshot");

  assert.deepEqual(validateDeploymentDocsText(text), [
    'docs/deployment.md must mention "Managed Redis with TLS".',
    'docs/deployment.md must mention "`JWT_SECRET_KEY` must be random".',
    'docs/deployment.md must mention "Bind the mobile app to its real EAS project".',
    'docs/deployment.md must mention "database backup".',
    'docs/deployment.md must mention "public HTTPS origins with no path prefix".',
    'docs/deployment.md must mention "origin-only HTTPS public API/admin origins".',
    'docs/deployment.md must mention "at least one configured frontend CORS origin".'
  ]);
});

test("rejects missing app quality and build command evidence", () => {
  const text = validDeploymentDocs()
    .replace("ruff format --check .\n", "")
    .replace("python -m compileall app tests migrations\n", "")
    .replace("alembic upgrade head\n", "")
    .replace("npm.cmd run typecheck\n", "")
    .replace("npm.cmd run build\n", "");

  assert.deepEqual(validateDeploymentDocsText(text), [
    "docs/deployment.md must include `ruff format --check .`.",
    "docs/deployment.md must include `python -m compileall app tests migrations`.",
    "docs/deployment.md must include `alembic upgrade head`.",
    "docs/deployment.md must include `npm.cmd run typecheck`.",
    "docs/deployment.md must include `npm.cmd run build`."
  ]);
});

test("rejects release gate commands hidden behind extra arguments", () => {
  const text = validDeploymentDocs().replace(
    "node scripts/run-release-gates.mjs\n",
    "node scripts/run-release-gates.mjs --skip-lockfiles\n"
  );

  assert.deepEqual(validateDeploymentDocsText(text), [
    "docs/deployment.md must include `node scripts/run-release-gates.mjs`."
  ]);
});

test("rejects app quality commands hidden behind extra arguments", () => {
  const text = validDeploymentDocs()
    .replace("ruff check .\n", "ruff check . --fix\n")
    .replace("npm.cmd test\n", "npm.cmd test -- --watch\n");

  assert.deepEqual(validateDeploymentDocsText(text), [
    "docs/deployment.md must include `ruff check .`.",
    "docs/deployment.md must include `npm.cmd test`."
  ]);
});

test("validates deployment docs from a root directory", () => {
  const root = mkdtempSync(join(tmpdir(), "places-deployment-docs-"));
  mkdirSync(join(root, "docs"));
  writeFileSync(join(root, "docs", "deployment.md"), validDeploymentDocs());

  assert.deepEqual(validateDeploymentDocs({ root }), []);
});

function validDeploymentDocs() {
  return `# Deployment

## Local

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
node scripts/validate-ci-workflow.mjs
node scripts/validate-release-runbook.mjs
node scripts/validate-release-gate-coverage.mjs
node scripts/validate-pr-template.mjs
node scripts/validate-backend-readiness.mjs
node scripts/validate-backend-worker-scheduler.mjs
node scripts/validate-backend-request-limits.mjs
node scripts/validate-compose-runtime.mjs
node scripts/validate-mobile-release-config.mjs
node scripts/validate-static-architecture.mjs
node scripts/run-release-gates.mjs
docker compose up --build
docker compose run --rm backend places-admin validate-config
docker compose run --rm backend places-admin create-admin
ruff format --check .
ruff check .
mypy app
python -m compileall app tests migrations
alembic upgrade head
pytest
npm.cmd run format:check
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
\`\`\`

These gates require backend/requirements.lock, backend/requirements-dev.lock,
mobile/package-lock.json, and admin/package-lock.json.
Local blocked workspaces may use \`--skip-lockfiles\` for the non-lockfile sweep,
but production release approval requires the default strict runner.
Compose uses init: true, pids_limit: 256, read-only filesystems, dropped capabilities,
and no-new-privileges.

## Staging And Production

- Managed PostgreSQL with PostGIS, TLS, and backups.
- Managed Redis with TLS.
- Production \`REDIS_URL\` must use \`rediss://\`.
- Production \`JWT_SECRET_KEY\` must be random.
- Bind the mobile app to its real EAS project.
- Frontend API base URLs must be public HTTPS origins with no path prefix.
- Backend release config must use origin-only HTTPS public API/admin origins.
- Configure at least one configured frontend CORS origin.
- Set GOOGLE_PLACES_DAILY_CALL_LIMIT when needed.

## Release Gates

Production releases require manual approval, database backup, and rollback plan.

\`\`\`powershell
node scripts/smoke-production-release.mjs
places-admin smoke-ai --confirm-paid-call
\`\`\`

Use SMOKE_REQUIRE_PROVIDER_REFRESH, SMOKE_MIN_RESULTS, and SMOKE_FETCH_PHOTO.
`;
}
