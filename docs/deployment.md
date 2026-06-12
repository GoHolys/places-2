# Deployment

## Local

1. Copy `.env.example` to `.env`.
2. Fill `JWT_SECRET_KEY` with a random value of at least 32 characters and no
   whitespace, and fill `GOOGLE_PLACES_API_KEY` with a real provider key. Fill
   `OPENAI_API_KEY` only when exercising AI enrichment locally.
3. Ensure dependency lockfiles are present before image or dependency installs:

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
```

For local operator convenience, the same validator set can be run
fail-fast with `node scripts/run-release-gates.mjs`. Keep the explicit command
list above current because CI and release-gate coverage checks verify every
individual gate remains documented. Use `node scripts/run-release-gates.mjs
--list` to inspect the discovered gates and `--only validate-readme` to rerun a
focused gate after a failure. Local blocked workspaces may use `--skip-lockfiles`
for the non-lockfile sweep, but production release approval requires the default
strict runner.

These gates require `backend/requirements.lock`,
`backend/requirements-dev.lock`, `mobile/package-lock.json`, and
`admin/package-lock.json`. The backend Docker image consumes
`backend/requirements.lock`; backend CI consumes `requirements-dev.lock`; and
the frontend apps use `npm ci` from committed npm v3 `package-lock.json` files.
The validators reject empty/stale backend locks and frontend locks whose root
dependency metadata no longer matches `package.json`, and the ignore-policy
validator keeps those lockfiles commit-eligible. CI runs these validators inside
backend, mobile, admin, and Docker jobs before dependency installation or image
construction.

After dependency lockfiles are generated and dependencies are installed, run
the same app quality and build checks that CI enforces:

```powershell
cd backend
ruff format --check .
ruff check .
mypy app
python -m compileall app tests migrations
alembic upgrade head
pytest

cd ../mobile
npm.cmd run format:check
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run build

cd ../admin
npm.cmd run format:check
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
```

4. Start PostgreSQL/PostGIS, Redis, migrations, backend, worker, scheduler, and admin:

```powershell
docker compose up --build
```

The `migrate` service runs `alembic upgrade head` before the API, worker, and
scheduler start. The app-owned Compose services inherit `init: true`,
`pids_limit: 256`, read-only root filesystems, `no-new-privileges:true`, and
`cap_drop: ALL`; Python services get `/tmp` tmpfs and the admin Nginx service
gets tmpfs mounts for `/tmp`, `/var/cache/nginx`, `/var/run`, and
`/var/log/nginx`. CI guards those settings with
`node scripts/validate-compose-security.mjs`. To rerun migrations manually after
pulling new code:

```powershell
docker compose run --rm migrate
```

5. Validate runtime configuration:

```powershell
docker compose run --rm backend places-admin validate-config
```

6. Create the first admin account after migrations:

```powershell
docker compose run --rm backend places-admin create-admin `
  --email admin@example.com `
  --password "use-a-real-long-random-password"
```

The admin bootstrap password must be supplied from a secrets manager or secure
shell history controls in production. The command rejects short, whitespace,
placeholder, example, and test-style password values.

7. Start the mobile app after installing dependencies:

```powershell
cd mobile
npm.cmd ci
npm.cmd run start
```

The admin dashboard is served by Docker Compose at `http://localhost:5173`.
For local Vite development instead, run `npm.cmd run dev` inside `admin/`.

## Staging And Production

Provision these outside the repository:

- Managed PostgreSQL with PostGIS, TLS, and backups; production `DATABASE_URL`
  must include a TLS query parameter such as `sslmode=require`,
  `sslmode=verify-full`, or provider-equivalent `ssl=require`.
- Managed Redis with TLS; production `REDIS_URL` must use `rediss://`.
- Secret manager entries for all environment variables. Production
  `JWT_SECRET_KEY` must be random, at least 32 characters, and whitespace-free.
  Production provider keys must be real, whitespace-free values rather than
  placeholder/test strings.
- Sentry projects for backend, mobile, and admin; backend production
  `SENTRY_DSN` must be a valid HTTPS DSN without whitespace, passwords, query
  strings, or fragments.
- OpenTelemetry collector/exporter; backend production
  `OTEL_EXPORTER_OTLP_ENDPOINT` must be a valid credential-free HTTPS
  endpoint.
- `OPENAI_API_KEY` is optional for core discovery. Without it, enrichment jobs
  are skipped and already-persisted/provider facts still power discovery.
  Configure it before releasing or validating AI-generated summaries; when set
  in production, it must pass the same non-placeholder and no-whitespace checks
  as required provider keys.
- HTTPS ingress for backend and admin.
- Set `ENVIRONMENT=production` and `VITE_API_BASE_URL` to the public HTTPS
  backend origin with no path prefix when building admin. Set
  `VITE_ENVIRONMENT=production` for
  non-Compose admin builds; Compose maps `ENVIRONMENT` into the admin build
  argument. Production admin builds reject malformed-DNS,
  localhost/private-address, non-HTTPS, credentialed, path-prefixed, or
  `@`-contaminated API URLs. The packaged
  production Nginx config also restricts admin `connect-src` to self and HTTPS;
  local Docker builds use
  `admin/nginx.local.conf` to allow the local backend.
- Set `ENVIRONMENT=staging` for staging and `ENVIRONMENT=production` for
  production. Both release environments fail configuration validation unless
  the backend uses real Google Places credentials, origin-only HTTPS public API/admin origins,
  at least one configured frontend CORS origin,
  TLS PostgreSQL/Redis URLs, Sentry, and OpenTelemetry endpoints.
- Set `EXPO_PUBLIC_API_BASE_URL` and `EXPO_PUBLIC_SENTRY_DSN` as EAS environment
  variables for preview and production mobile builds. Non-development mobile
  builds reject malformed-DNS, localhost/private-address, non-HTTPS,
  credentialed, path-prefixed, or `@`-contaminated API URLs, and configured mobile Sentry DSNs must be valid
  HTTPS DSNs. Use public HTTPS origins with no path prefix for both frontend API
  base URLs, such as `https://api.example.com`, not
  `https://api.example.com/api` or `https://api.example.com/v1`.
- Set `VITE_SENTRY_DSN` for production admin builds when enabling browser
  telemetry; configured admin Sentry DSNs must be valid HTTPS DSNs.
- Bind the mobile app to its real EAS project before releasing updates:
  run `npx eas init` and `npx eas update:configure`, then commit the generated
  `expo.updates.url` and `expo.extra.eas.projectId` values. The update URL must
  use the canonical `https://u.expo.dev/<project-uuid>` form with no query,
  fragment, or extra path segments.
  The CI production-config job runs
  `node scripts/validate-mobile-release-config.mjs` and fails until those real
  EAS values are present and match. Keep `expo.ios.bundleIdentifier` and
  `expo.android.package` set to real non-placeholder native app identifiers.
  Keep `mobile/eas.json` on EAS CLI 14.0.0 or newer with
  `cli.appVersionSource` set to `remote`, development and preview builds set to
  internal distribution, production `autoIncrement: true`, distinct
  preview/production channels, and a configured `submit.production` profile.
- Set `TRUST_FORWARDED_FOR=true` only when ingress overwrites client forwarding headers.
- Tune `DISCOVERY_CACHE_TTL_SECONDS` for provider cost/latency and
  `PROVIDER_STALE_AFTER_HOURS` for Google Places refresh freshness.
- Set `GOOGLE_PLACES_DAILY_CALL_LIMIT` when you want the backend to fail closed
  before making paid Google Places search, details, or photo calls after a daily
  Redis-tracked budget is exhausted. Keep cloud-side provider quotas and budget
  alerts enabled as the external source of truth.
- Tune `TRENDING_REFRESH_INTERVAL_MINUTES`, `PROVIDER_REFRESH_INTERVAL_MINUTES`,
  and `ANALYTICS_CLEANUP_INTERVAL_MINUTES` for worker cadence and provider quota.
- EAS project credentials for mobile preview and production builds, plus preview
  and production EAS Update channels.
- Google Places API quotas, budget alerts, and field-mask monitoring.

## Release Gates

Pull requests should run lint, format, type checks, unit tests, migrations, and
build checks. Production releases require committed backend pip lockfiles,
committed mobile/admin `package-lock.json` files, passing Compose security and
mobile EAS release-config checks, manual approval, database backup, migration
plan, and rollback plan.
CI also runs `node scripts/validate-ci-workflow.mjs` to keep required jobs,
least-privilege workflow permissions, concurrency cancellation, bounded job
timeouts, pinned Python/Node runtimes, and Docker validation gates wired in,
`node scripts/validate-source-artifacts.mjs` to reject generated bytecode and
test/linter cache artifacts in the source tree,
`node scripts/validate-architecture-docs.mjs` to keep the runtime component,
data-flow, provider, and AI architecture guide aligned with production
behavior,
`node scripts/validate-privacy-security-docs.mjs` to keep the location,
authentication, API protection, admin security, and secret-policy guide aligned
with production behavior,
`node scripts/validate-dependabot-config.mjs` to keep dependency update
automation enabled for GitHub Actions, backend Python packages, frontend npm
packages, and backend/admin Docker base images,
`node scripts/validate-codeql-workflow.mjs` to keep CodeQL static analysis
enabled for Python and JavaScript/TypeScript code,
`node scripts/validate-release-runbook.mjs` to keep the manual approval,
backup, launch-city smoke-test, city-quality review, monitoring, and rollback
checklist present,
`node scripts/validate-verification-docs.mjs` to keep the verification guide
aligned with local checks, blocked-environment evidence, and release
requirements,
`node scripts/validate-production-readiness-audit.mjs` to keep the production
readiness audit aligned with evidence, local verification, remaining release
gates, and the completion decision,
`node scripts/validate-pr-template.mjs` to keep pull requests asking for
verification, config, migration, privacy, observability, rollout, and rollback
evidence,
`node scripts/validate-runtime-manifests.mjs` to keep backend and frontend
runtime metadata plus frontend quality/build scripts aligned with CI and Docker,
`node scripts/validate-backend-readiness.mjs` to keep `/health`, `/ready`,
bounded Redis/database/Alembic readiness checks, and the backend Docker
`/ready` healthcheck wired in,
`node scripts/validate-backend-worker-scheduler.mjs` to keep Dramatiq worker
actor imports, scheduled trending/cleanup/provider-refresh jobs,
typed failure-tolerant scheduler logs, bounded sleeps, and Compose
worker/scheduler commands wired in,
`node scripts/validate-backend-migration-schema.mjs` to ensure SQLAlchemy model
tables, mapped columns, foreign keys, explicit constraints, explicit indexes,
and PostGIS usage are committed in Alembic migrations with a valid single-head
revision graph and non-pass downgrade paths,
`node scripts/validate-api-contract.mjs` to keep plan-required backend routes
and mobile/admin API client paths aligned,
`node scripts/validate-discovery-ranking-contract.mjs` to keep deterministic
ranking weights, hard filters, explainable recommendation reasons, discovery
cache keys, provider refresh fallback, and discovery request bounds wired in,
`node scripts/validate-itinerary-contract.mjs` to keep Smart Itinerary Lite
route ordering, stop caps, walking/transit estimates, closed-place warnings,
and safe Google Maps directions URLs wired in,
`node scripts/validate-backend-authz-contract.mjs` to keep backend public,
optional-user, authenticated-user, and admin route policies explicit,
`node scripts/validate-backend-rate-limit-contract.mjs` to keep global,
auth, write, and endpoint-specific backend rate-limit policies explicit,
`node scripts/validate-backend-request-limits.mjs` to keep backend write-path
request body caps, declared-length rejection, stream-limit rejection, and
stable oversized-body error envelopes wired in,
`node scripts/validate-backend-route-responses.mjs` to require every backend
JSON route to use an explicit response model,
`node scripts/validate-backend-schema-contract.mjs` to require backend
Pydantic models to inherit the fail-closed `StrictModel`,
`node scripts/validate-zod-strict-schemas.mjs` to reject permissive frontend
Zod object schemas in production source,
`node scripts/validate-backend-security-headers.mjs` to keep backend API
security headers, production HSTS/CSP, and cache-control behavior wired in,
`node scripts/validate-backend-release-config.mjs` to keep backend
staging/production URL, secret, datastore TLS, non-empty CORS origin, and
observability validation fail-closed,
`node scripts/validate-compose-runtime.mjs` to keep local Compose PostGIS,
Redis, migration, backend, and admin runtime topology aligned with production
expectations,
`node scripts/validate-observability-contract.mjs` to keep backend
Sentry/OpenTelemetry and mobile/admin Sentry initialization wired through
validated DSN helpers,
`node scripts/validate-analytics-contract.mjs` to keep analytics event privacy,
anonymous-session bounds, metadata limits, rate limiting, persistence
constraints, duplicate ranking-influencing event suppression, trending inputs,
and bounded observable retention cleanup with a supporting `created_at` index
wired in,
`node scripts/validate-privacy-contract.mjs` to keep account deletion,
deleted-user auth guards, backend PII cleanup, local cache clearing, and privacy
documentation aligned,
`node scripts/validate-ai-contract.mjs` to keep OpenAI optionality, bounded
provider-fact prompt input, no-invented-facts prompting, strict structured
outputs, source-field attribution, and AI smoke safety wired in,
`node scripts/validate-provider-contract.mjs` to keep Google Places field-mask
cost controls, streamed provider JSON response caps, Redis daily budget
reservation, provider metrics, provider schema bounds, and photo-proxy safety
wired in,
`node scripts/validate-secret-hygiene.mjs` to reject committed high-confidence
secret patterns and populated secret values in env examples,
`node scripts/validate-env-contract.mjs` to keep root/backend/admin env
examples, backend settings, frontend public env references, and Compose wiring
aligned,
`node scripts/validate-admin-nginx-config.mjs` to keep production admin CSP and
security headers strict,
`node scripts/validate-dockerfiles.mjs` to keep backend/admin images hardened
and lockfile-backed, including the backend runtime healthcheck dependency,
`node scripts/validate-docker-contexts.mjs` to keep build contexts from sending
env files and noisy local artifacts,
`node scripts/validate-compose-security.mjs` to keep app-owned Compose services
running with `init: true`, `pids_limit: 256`, read-only filesystems, dropped capabilities,
no-new-privileges, and explicit tmpfs writable paths, plus
`node scripts/validate-static-architecture.mjs` to keep production frontend
modules free of `any`, React class components, and unexpected default exports,
to keep non-layout Expo route files limited to screen composition, and to reject
placeholder implementation markers, fake provider patterns, broad suppression
comments, production debug output, and backend router persistence/repository
boundary violations in production paths. The mobile EAS
release binding is guarded by `node scripts/validate-mobile-release-config.mjs`.
After deploying staging or production, run the API smoke gate against a launch-city
coordinate:

```powershell
$env:SMOKE_API_BASE_URL="https://api.example.com"
$env:SMOKE_LATITUDE="32.0853"
$env:SMOKE_LONGITUDE="34.7818"
$env:SMOKE_MIN_RESULTS="10"
node scripts/smoke-production-release.mjs
```

`SMOKE_API_BASE_URL` must be the public backend HTTPS origin with no path
prefix, query string, fragment, whitespace, or embedded credentials.
Set `SMOKE_REQUIRE_PROVIDER_REFRESH=true` when validating an empty or freshly
reset environment that must call Google Places during discovery. Set
`SMOKE_MIN_RESULTS` to the approved city-specific minimum from the release
runbook. The smoke gate rejects launch-city recommendations that lack category
labels, in-radius `distance_meters`, ranking scores, recommendation reasons, or
unique place IDs, rejects stale discovery responses, requires JSON content
types, and caps API JSON responses before parsing. When `SMOKE_OPEN_NOW=true`,
each result must report `is_open_now=true`. Automatic redirects are disabled and
treated as smoke failures. Set
`SMOKE_REQUIRE_PHOTO=true` to require a photo URL in discovery results, and set
`SMOKE_FETCH_PHOTO=true` only when intentionally validating a paid proxied photo
media fetch; that optional photo read is stream-capped before the 8 MiB smoke
photo limit can be exceeded, while place-detail photo metadata is capped and
schema-checked during the detail smoke. Place-detail `data_freshness_at` must
be within the default 72-hour smoke freshness window unless
`SMOKE_MAX_DATA_FRESHNESS_HOURS` is intentionally set for the release; stale or
future-dated detail timestamps are smoke failures.

When validating AI summaries with a real `OPENAI_API_KEY`, run the backend AI
smoke command. It does not persist data, but it does make a real OpenAI request:

```powershell
docker compose run --rm backend places-admin smoke-ai --confirm-paid-call
```
