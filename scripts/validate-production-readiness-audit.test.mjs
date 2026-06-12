import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  validateProductionReadinessAudit,
  validateProductionReadinessAuditText
} from "./validate-production-readiness-audit.mjs";

test("accepts a complete production readiness audit", () => {
  assert.deepEqual(validateProductionReadinessAuditText(validAudit()), []);
});

test("rejects missing audit headings and stale gate commands", () => {
  const audit = validAudit()
    .replace("## Remaining Release Gates\n", "")
    .replace("node scripts/validate-production-readiness-audit.mjs\n", "")
    .replace("node scripts/validate-architecture-docs.mjs\n", "")
    .replace("node scripts/validate-privacy-security-docs.mjs\n", "")
    .replace("node scripts/validate-verification-docs.mjs\n", "")
    .replace("node scripts/validate-ci-workflow.mjs\n", "")
    .replace("node scripts/validate-release-gate-coverage.mjs\n", "")
    .replace("node scripts/validate-mobile-release-config.mjs\n", "")
    .replace("node --test scripts/run-release-gates.test.mjs\n", "")
    .replace("node scripts/run-release-gates.mjs\n", "")
    .replace("`node --test scripts/*.test.mjs` passing 537 tests", "script tests passed");

  assert.deepEqual(validateProductionReadinessAuditText(audit), [
    "production readiness audit must include ## Remaining Release Gates.",
    "production readiness audit must include `node scripts/validate-production-readiness-audit.mjs`.",
    "production readiness audit must include `node scripts/validate-architecture-docs.mjs`.",
    "production readiness audit must include `node scripts/validate-privacy-security-docs.mjs`.",
    "production readiness audit must include `node scripts/validate-verification-docs.mjs`.",
    "production readiness audit must include `node scripts/validate-ci-workflow.mjs`.",
    "production readiness audit must include `node scripts/validate-release-gate-coverage.mjs`.",
    "production readiness audit must include `node scripts/validate-mobile-release-config.mjs`.",
    "production readiness audit must include `node --test scripts/run-release-gates.test.mjs`.",
    "production readiness audit must include `node scripts/run-release-gates.mjs`.",
    'production readiness audit must mention "`node --test scripts/*.test.mjs` passing 537 tests".',
    "production readiness audit must keep lockfiles, dependencies, EAS, and infrastructure in remaining release gates."
  ]);
});

test("rejects missing evidence and external release blockers", () => {
  const audit = validAudit()
    .replace("| Real provider integration, no production fake provider | `backend/app/modules/places/google_places.py` | Implemented; requires real `GOOGLE_PLACES_API_KEY` smoke test |\n", "")
    .replace("| 9. Real data sources | Google Places provider and internal curated layer | `backend/app/modules/places/google_places.py` | Implemented; requires real `GOOGLE_PLACES_API_KEY` smoke test |\n", "")
    .replace("real `OPENAI_API_KEY` paid-call smoke", "AI smoke")
    .replace("mobile/package-lock.json", "mobile lock")
    .replace("managed PostGIS", "database service");

  assert.deepEqual(validateProductionReadinessAuditText(audit), [
    'production readiness audit must include evidence row "Real provider integration, no production fake provider".',
    'production readiness audit must include plan checklist row "9. Real data sources".',
    'production readiness audit must mention "mobile/package-lock.json".',
    'production readiness audit must mention "real `GOOGLE_PLACES_API_KEY` smoke test".',
    'production readiness audit must mention "real `OPENAI_API_KEY` paid-call smoke".',
    'production readiness audit must mention "managed PostGIS".'
  ]);
});

test("rejects completion decisions that overstate production readiness", () => {
  const audit = validAudit()
    .replace("Not complete from this workspace", "Complete")
    .replace("requires external services, real secrets,\nand staging/production infrastructure", "is ready");

  assert.deepEqual(validateProductionReadinessAuditText(audit), [
    'production readiness audit must mention "Not complete from this workspace".',
    "production readiness audit must state Definition of Done is not complete from this workspace.",
    "production readiness audit must keep external services, real secrets, and infrastructure in the completion decision."
  ]);
});

test("validates production readiness audit from a root directory", () => {
  const root = mkdtempSync(join(tmpdir(), "places-production-readiness-audit-"));
  mkdirSync(join(root, "docs"), { recursive: true });
  writeFileSync(join(root, "docs", "production-readiness-audit.md"), validAudit());

  assert.deepEqual(validateProductionReadinessAudit({ root }), []);
});

function validAudit() {
  return `# Production Readiness Audit

## Objective

Build the plan.md tourist discovery product with real accounts, real provider-backed places,
PostgreSQL/PostGIS persistence, deterministic ranking, AI enrichment bounded by retrieved facts,
CI/CD gates, init: true, pids_limit: 256, and deployment documentation.

## Evidence Checklist

| Requirement | Evidence | Current Status |
| --- | --- | --- |
| FastAPI backend with feature modules | \`backend/app/main.py\` | Implemented |
| PostgreSQL/PostGIS persistence | \`backend/app/models.py\` | Implemented |
| Real provider integration, no production fake provider | \`backend/app/modules/places/google_places.py\` | Implemented; requires real \`GOOGLE_PLACES_API_KEY\` smoke test |
| Deterministic explainable ranking | \`scripts/validate-discovery-ranking-contract.mjs\` | Implemented |
| Auth, guest mode, refresh rotation | \`backend/app/modules/auth/*\` | Implemented |
| Saved places and collections | \`backend/app/modules/saved/*\` | Implemented |
| Preferences/personalization signals | \`backend/app/modules/preferences/*\` | Implemented |
| Analytics and trending | \`backend/app/modules/analytics/*\` | Implemented |
| Report inaccurate info flow | \`backend/app/modules/places/places_router.py\` | Implemented |
| Admin moderation dashboard | \`admin/src/routes/*\` | Implemented |
| AI enrichment without invented facts | \`backend/app/modules/ai_enrichment/*\` | Implemented |
| Mobile discovery UX | \`mobile/src/modules/discovery/*\` | Implemented |
| Observability hooks | \`backend/app/core/telemetry.py\` | Implemented |
| Dockerized local services | \`docker-compose.yml\` | Implemented |
| CI/CD gates | \`.github/workflows/ci.yml\` | Implemented |
| Production config validation | \`backend/app/core/config.py\` | Implemented |

## Plan-To-Artifact Completion Checklist

| Plan Section | Concrete Deliverable | Artifact Evidence | Completion Status |
| --- | --- | --- | --- |
| 2. Non-negotiable requirements | Production-only real data and persistence | \`scripts/validate-static-architecture.mjs\` | Code guarded; live smoke still required |
| 4. First market wedge | Launch-city quality controls | \`docs/runbooks/production-release.md\` | Real launch-city evidence still required |
| 6. Core user experience | Location, preferences, ranked feed, returning-user refresh | \`mobile/src/modules/discovery/*\` | Implemented |
| 7. Main app sections | Discovery, map, detail, saved, preferences, itinerary lite | \`mobile/src/modules/*\` | Implemented |
| 8. Production V1 must-haves | Auth, discovery, provider data, analytics, admin, privacy | \`backend/app/modules/*\` | Implemented at code level |
| 9. Real data sources | Google Places provider and internal curated layer | \`backend/app/modules/places/google_places.py\` | Implemented; requires real \`GOOGLE_PLACES_API_KEY\` smoke test |
| 10. AI usage policy | Structured retrieval-only AI enrichment | \`backend/app/modules/ai_enrichment/*\` | Real OpenAI smoke required |
| 11. Recommendation system | Deterministic ranking and explanations | \`scripts/validate-discovery-ranking-contract.mjs\` | Implemented |
| 12-13. Personalization and trending | Explicit preferences, implicit signals, trending jobs | \`scripts/validate-analytics-contract.mjs\` | Implemented |
| 14-16. Technical architecture | Expo, FastAPI, feature modules, static architecture guards | \`scripts/validate-static-architecture.mjs\` | Implemented |
| 17. Database plan | PostGIS schema and migrations | \`scripts/validate-backend-migration-schema.mjs\` | Live migration smoke required |
| 18. API design | Auth, preferences, discovery, places, saved, events, admin endpoints | \`scripts/validate-api-contract.mjs\` | Implemented |
| 19-20. Discovery and caching flow | Redis cache, provider refresh, ranking, mobile cache | \`scripts/validate-discovery-ranking-contract.mjs\` | Implemented |
| 21-22. Privacy and security | Minimal location storage, auth, rate limits, headers, admin RBAC | \`scripts/validate-privacy-contract.mjs\` | Implemented |
| 23-24. Admin and quality control | Moderation, reports, provider freshness, audit logs | \`scripts/validate-admin-ui-schemas.mjs\` | Implemented |
| 25-26. UX and poor-network behavior | Premium UI and recoverable cache fallbacks | \`scripts/validate-mobile-ui-formatters.mjs\` | Implemented |
| 27. Observability and analytics | Product analytics and Sentry/OpenTelemetry wiring | \`scripts/validate-observability-contract.mjs\` | Real projects required |
| 28-29. Testing and CI/CD | Tests, validators, CI jobs, builds | \`.github/workflows/ci.yml\` | Dependencies still required |
| 30. Deployment environments | Compose, staging/production config, smoke runbook | \`docker-compose.yml\` | Provisioning still required |
| 34. AI agent build instructions | No placeholders/TODOs and guarded architecture | \`scripts/validate-source-artifacts.mjs\` | Implemented |
| 35. Definition of Done | Tourist can open app and see real places | Requires lockfiles, dependencies, EAS, secrets, and infrastructure | Not complete from this workspace |

## Local Verification Performed

\`node --test scripts/*.test.mjs\` passing 537 tests.
node scripts/run-release-gates.mjs --skip-lockfiles returned release_gates_ok count=47.
The strict validator sequence correctly fails when lockfiles are absent and remains the production release path.
CI workflow validation rejects \`--skip-lockfiles\`.
CI workflow validation enforces backend/frontend quality and build gates.
CI workflow validation enforces pull_request and pushes to main.
Release automation cannot use the local-only bypass.
The env contract covers origin-only frontend API base URL examples/defaults.
backend staging/production \`API_BASE_URL\` must be origin-only.
The smoke gate has origin-only API base URL enforcement.
admin Docker build-time API URL validation is covered by the Dockerfile checks.
node scripts/validate-production-readiness-audit.mjs
node scripts/validate-backend-lockfiles.mjs
node scripts/validate-frontend-lockfiles.mjs
node scripts/validate-source-artifacts.mjs
node scripts/validate-ignore-policy.mjs
node scripts/validate-architecture-docs.mjs
node scripts/validate-privacy-security-docs.mjs
node scripts/validate-readme.mjs
node scripts/validate-deployment-docs.mjs
node scripts/validate-verification-docs.mjs
node scripts/validate-ci-workflow.mjs
node scripts/validate-release-runbook.mjs
node scripts/validate-release-gate-coverage.mjs
node scripts/validate-mobile-release-config.mjs
node scripts/validate-static-architecture.mjs
node --test scripts/run-release-gates.test.mjs
node scripts/run-release-gates.mjs
node scripts/run-release-gates.mjs --skip-lockfiles
node scripts/smoke-production-release.mjs
places-admin smoke-ai --confirm-paid-call

The gates require backend/requirements.lock, backend/requirements-dev.lock,
mobile/package-lock.json, and admin/package-lock.json.
Real validation still needs a real \`OPENAI_API_KEY\` paid-call smoke,
a real EAS project, managed PostGIS, Redis TLS, Sentry, and OpenTelemetry.

## Remaining Release Gates

Generate lockfiles, install dependencies, bind EAS, and provision infrastructure.

## Completion Decision

The product is not released because it requires external services, real secrets,
and staging/production infrastructure.
`;
}
