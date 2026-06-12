# Production Release Runbook

This runbook is the operator checklist for a staging or production release. It
does not replace CI; it records the release-specific evidence that cannot be
proved from this repository alone, such as real secrets, backups, deployed
services, EAS channels, and live smoke-test results.

## Release Inputs

- Release version, commit SHA, release owner, and approval owner.
- Target environment: staging or production.
- Backend image tag, admin image tag, and mobile EAS update channel.
- Frontend API origin values for `VITE_API_BASE_URL` and
  `EXPO_PUBLIC_API_BASE_URL`, confirmed as public HTTPS origins with no path
  prefix, query string, fragment, or embedded credentials.
- Approved launch-city list, smoke coordinates, approved `SMOKE_MIN_RESULTS`
  threshold, and city-quality reviewer.
- Migration summary and whether the database change is backward compatible.
- Rollback owner and rollback decision deadline.
- Links to Sentry release, OpenTelemetry dashboard, provider quota dashboard,
  and database backup or restore point.

## Pre-Release Verification

Run these gates from a clean checkout before building release artifacts:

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
node scripts/validate-runtime-manifests.mjs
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
```

You may run the same validator set fail-fast with
`node scripts/run-release-gates.mjs`; archive its output along with the
individual CI job results. Keep the explicit command list above in the runbook
so release review can see the exact gates. Use `--list` to inspect the
discovered gates and `--only validate-readme` to rerun a focused gate after a
failure. Do not pass `--skip-lockfiles` during release approval; that option is
only for local non-lockfile verification while generated lockfiles are blocked.

The full CI-equivalent dependency checks must also pass after dependencies are
installed: backend format, lint, typecheck, migrations, and tests; mobile/admin
format, lint, typecheck, tests, and builds; Docker image builds; and CodeQL.

Archive the app quality/build command output with the release evidence:

```bash
cd backend
ruff format --check .
ruff check .
mypy app
python -m compileall app tests migrations
alembic upgrade head
pytest

cd ../mobile
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build

cd ../admin
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
```

Before touching production data:

- Confirm the release was approved by the approval owner.
- Confirm current provider quotas and budget alerts are healthy.
- Confirm Sentry and OpenTelemetry dashboards are receiving data.
- Create or verify a database backup/restore point for the target environment.
- Confirm the migration plan and rollback plan have been reviewed.
- Confirm `node scripts/validate-mobile-release-config.mjs` passes against the
  committed EAS project and update configuration.

## Deployment Sequence

1. Build backend and admin images from the approved commit SHA.
2. Deploy backend image to staging first and run migrations with:

```powershell
alembic upgrade head
```

3. Verify `/health` and `/ready` before routing user traffic.
4. Deploy the admin image after the backend is ready.
5. Publish the mobile preview or production EAS update to the approved channel.
6. Repeat the same order for production after staging smoke tests pass.

Do not promote if migrations fail, readiness fails, provider quotas are
exhausted, Sentry error rate spikes, or smoke tests return incorrect data.

## Smoke Tests

Run the API smoke test against a launch-city coordinate:

```powershell
$env:SMOKE_API_BASE_URL="https://api.example.com"
$env:SMOKE_LATITUDE="32.0853"
$env:SMOKE_LONGITUDE="34.7818"
$env:SMOKE_MIN_RESULTS="10"
node scripts/smoke-production-release.mjs
```

`SMOKE_API_BASE_URL` must be the public backend HTTPS origin with no path
prefix, query string, fragment, whitespace, or embedded credentials.
Use the city-specific approved `SMOKE_MIN_RESULTS` threshold from the release
inputs. Do not promote if the launch-city top results are sparse, irrelevant,
missing ranking scores, recommendation reasons, usable categories, in-radius
distances, or unique place IDs, closed unexpectedly, or visibly below the
reviewed quality bar. Do not promote on `stale=true` discovery responses. The
smoke gate also requires `is_open_now=true` for every result when
`SMOKE_OPEN_NOW=true`, requires JSON content types, rejects invalid UTF-8 JSON
bytes, caps API JSON responses before parsing, caps place-detail photo metadata, and requires place-detail
`data_freshness_at` to be within 72 hours by default. Set
`SMOKE_MAX_DATA_FRESHNESS_HOURS` only when the release owner approves a
different freshness window. The smoke gate also stream-caps optional photo
fetches before the 8 MiB photo limit can be exceeded; treat non-JSON,
invalid-UTF-8 JSON, oversized JSON, stale or future-dated detail freshness,
malformed photo metadata, or oversized photo responses as release blockers.
Redirected smoke responses are also release blockers because the smoke client
disables automatic redirect following.

For an empty or freshly reset environment, require a provider-backed refresh:

```powershell
$env:SMOKE_REQUIRE_PROVIDER_REFRESH="true"
node scripts/smoke-production-release.mjs
```

This must prove provider-backed Google Places discovery before the launch-city
quality review is accepted.

When validating AI summaries with a real OpenAI key, run the explicit paid-call
smoke and review the structured output for provider-fact grounding:

```powershell
places-admin smoke-ai --confirm-paid-call
```

Also verify:

- Mobile opens to discovery and can save, unsave, view details, and open
  directions.
- Admin can list places, resolve reports, update moderation state, and see audit
  logs.
- Sentry has no new release-blocking errors.
- OpenTelemetry shows healthy API, provider, Redis, and database latency.
- Google Places usage and application-level daily budget counters are within
  the approved range.

## Rollback Procedure

Start rollback when readiness fails, smoke tests fail, error rate exceeds the
release threshold, provider costs exceed the approved range, or data integrity
is in doubt.

1. Stop promotion and assign the rollback owner.
2. Restore the previous backend image tag and admin image tag.
3. Repoint the mobile EAS update channel to the last known-good update.
4. If the migration was not backward compatible, restore the verified database
   backup or follow the reviewed database rollback script.
5. Clear only affected Redis discovery/provider cache keys if stale data caused
   the incident.
6. Re-run `/health`, `/ready`, `node scripts/smoke-production-release.mjs`, and
   any failed targeted smoke.
7. Record the incident timeline, customer impact, final state, and follow-up
   fixes before attempting another release.

## Post-Release Monitoring

Watch these for at least 60 minutes after production promotion:

- API latency and error rate.
- Provider API latency, error rate, and daily call budget usage.
- Redis cache hit rate and failures.
- Database slow queries and connection saturation.
- Background worker and scheduler failures.
- Mobile/admin Sentry release issues.
- Discovery conversion events: impressions, place opens, saves, directions
  taps, reports, and filter usage.

Escalate if any metric deviates from the approved release threshold or if
tourist-facing discovery quality is visibly degraded.

## Evidence To Archive

- Approved commit SHA and image tags.
- CI run URL and CodeQL status.
- Backup/restore-point identifier.
- Migration result.
- Launch-city coordinates, `SMOKE_MIN_RESULTS`, smoke-test output including
  category/distance/duplicate-result checks, and city-quality review notes.
- Sentry release URL and OpenTelemetry dashboard snapshot.
- Provider quota and cost snapshot.
- Mobile EAS update ID and channel.
- Rollback decision, even when rollback was not needed.
