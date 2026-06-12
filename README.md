# Smart Tourist Discovery

Production-oriented monorepo for a tourist discovery app: FastAPI backend, Expo
mobile app, React admin dashboard, PostgreSQL/PostGIS persistence, Redis
caching, provider integrations, deterministic ranking, analytics, moderation,
and observability hooks.

## Apps

- `backend/` - FastAPI API, SQLAlchemy models, Alembic migrations, Google
  Places provider, ranking, auth, moderation, analytics, AI enrichment
  contracts.
- `mobile/` - Expo Router React Native app for tourists.
- `admin/` - React + TanStack admin dashboard for quality control.

## Local Services

Copy `.env.example` to `.env`, fill real secrets, then run:

```powershell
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
docker compose up --build
```

The same validator set can be run as a single fail-fast command with:

```powershell
node scripts/run-release-gates.mjs
```

Use `--list` to print the discovered gates and `--only validate-readme` to
rerun a focused gate after a failure. In a local workspace where generated
lockfiles are still blocked by registry access, `--skip-lockfiles` runs only
the non-lockfile gates; do not use that option for production release approval.

The lockfile validators require `backend/requirements.lock`,
`backend/requirements-dev.lock`, `mobile/package-lock.json`, and
`admin/package-lock.json`. The backend locks must pin declared runtime/dev
dependencies plus transitive constraints, and the dev lock must carry the
runtime lock constraint set. The frontend locks must be npm v3 files whose root
dependency metadata matches `package.json` and whose direct dependency entries
include resolved URL and integrity metadata. Generate and commit those files
before using `npm ci`, backend constrained installs, or Docker image builds.
The environment contract validator keeps root/backend/admin env examples,
backend `Settings` fields, mobile Expo public env references, admin Vite public
env references, and Compose runtime/build wiring in sync.

Compose starts PostgreSQL/PostGIS, Redis, migrations, backend, worker, scheduler, and
admin services. The app-owned containers use `init: true`, `pids_limit: 256`,
read-only root filesystems, `no-new-privileges:true`, dropped Linux capabilities,
and explicit tmpfs writable paths. The backend will be available at
`http://localhost:8000`; the admin dashboard will be available at
`http://localhost:5173`.

## Required Runtime Configuration

Staging and production paths require real external services:

- PostgreSQL with PostGIS
- Redis
- Google Places API key
- OpenAI API key for AI enrichment when AI summaries are enabled
- Sentry DSNs for backend/mobile/admin
- HTTPS termination and a managed secret store outside local development

The app intentionally does not ship mock production providers or in-memory persistence.
Backend configuration validation rejects local/insecure datastores, missing
Google Places credentials, missing observability endpoints, embedded-credential
operational URLs, and non-HTTPS public URLs in both staging and production.
Backend `API_BASE_URL` and frontend `EXPO_PUBLIC_API_BASE_URL` /
`VITE_API_BASE_URL` must be public HTTPS origins with no path prefix, query
string, fragment, embedded credentials, malformed DNS labels, or private-address
hosts; use `https://api.example.com`, not `https://api.example.com/api` or
`https://api.example.com/v1`.

## Backend Checks

```powershell
cd backend
ruff format --check .
ruff check .
mypy app
python -m compileall app tests migrations
alembic upgrade head
pytest
```

## Frontend Checks

```powershell
cd mobile
npm.cmd ci
npm.cmd run format:check
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run build

cd ../admin
npm.cmd ci
npm.cmd run format:check
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run build
```

PowerShell may block `npm.ps1`; use `npm.cmd` on Windows if needed.

## Deployment Notes

This repository contains deployable application code and CI gates, but real
staging/production environments require managed infrastructure provisioning,
real secrets, domain configuration, backups, Sentry projects, analytics sinks,
and app-store/EAS setup outside this workspace.

After deploying a real backend environment, run the dependency-free smoke gate:

```powershell
$env:SMOKE_API_BASE_URL="https://api.example.com"
$env:SMOKE_LATITUDE="32.0853"
$env:SMOKE_LONGITUDE="34.7818"
node scripts/smoke-production-release.mjs
```

`SMOKE_API_BASE_URL` must be the public backend HTTPS origin with no path
prefix, query string, fragment, whitespace, or embedded credentials.
Set `SMOKE_REQUIRE_PROVIDER_REFRESH=true` for a first-run provider refresh smoke,
and `SMOKE_FETCH_PHOTO=true` only when intentionally validating a proxied photo
media request against the provider. The smoke gate rejects launch-city
recommendations that lack category labels, in-radius `distance_meters`, ranking
scores, recommendation reasons, or unique place IDs, and rejects stale discovery
responses. When `SMOKE_OPEN_NOW=true`, each returned place must report
`is_open_now=true`. The smoke gate also caps API JSON responses before parsing
after requiring a JSON content type and valid UTF-8 bytes. Optional photo smoke fetches are
stream-capped before the 8 MiB photo limit can be exceeded, and place-detail
photo metadata is bounded. Place-detail `data_freshness_at` must be no older
than 72 hours by default; adjust `SMOKE_MAX_DATA_FRESHNESS_HOURS` only when the
release owner has approved a different freshness window. Stale or future-dated
detail timestamps are release blockers. Automatic redirects are disabled, so
redirected smoke responses are release blockers.

When `OPENAI_API_KEY` is configured for the backend, run the AI enrichment smoke
gate with an explicit paid-call confirmation:

```powershell
docker compose run --rm backend places-admin smoke-ai --confirm-paid-call
```

Static architecture rules are included in the local gate list above. To run only
those dependency-free checks:

```powershell
node --test scripts/validate-static-architecture.test.mjs
node scripts/validate-static-architecture.mjs
```

## Docs

- [Architecture](docs/architecture.md)
- [Privacy and security](docs/privacy-security.md)
- [Deployment](docs/deployment.md)
- [Production release runbook](docs/runbooks/production-release.md)
- [Verification](docs/verification.md)
- [Production readiness audit](docs/production-readiness-audit.md)
