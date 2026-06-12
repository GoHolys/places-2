# Verification

## Available Local Verification

The current dependency-free Node verification pass completed with
`node --test scripts/*.test.mjs` passing 537 tests. The canonical
non-blocked local sweep is `node scripts/run-release-gates.mjs --skip-lockfiles`,
which returns `release_gates_ok count=47` while dependency lockfiles are absent.

The direct Python interpreter also runs backend syntax verification. The generic
`python.exe` launcher in this shell is blocked by a Windows logon-session
failure, which is tracked in the blocked section.

```powershell
@'
from pathlib import Path
import ast
root = Path(r"C:\Users\Ariel\Documents\places-2")
paths = [
  *root.joinpath("backend", "app").rglob("*.py"),
  *root.joinpath("backend", "tests").rglob("*.py"),
  *root.joinpath("backend", "migrations").rglob("*.py"),
]
for path in paths:
    ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
print(f"python_ast_ok files={len(paths)}")
'@ | & 'C:\Users\Ariel\AppData\Local\Python\pythoncore-3.14-64\python.exe' -
```

The latest direct-interpreter run completed with `python_ast_ok files=113`.
The same interpreter also completed bytecode compilation for backend app, tests,
and migrations with bytecode redirected outside the repository:

```powershell
$env:PYTHONPYCACHEPREFIX = 'C:\Users\Ariel\.codex\memories\places-2-pycache-verify'
& 'C:\Users\Ariel\AppData\Local\Python\pythoncore-3.14-64\python.exe' -m compileall -q backend/app backend/tests backend/migrations
```

This is the same bytecode compile gate as `compileall backend/app backend/tests backend/migrations`,
with generated cache files kept outside the source tree.
After the run, `node scripts/validate-source-artifacts.mjs` returns
`source_artifacts_ok`.

Docker Compose configuration can be rendered without a local `.env` file:

```powershell
docker compose --env-file .env.example config
```

On this machine it succeeds but prints warnings about
`C:\Users\Ariel\.docker\config.json` access.

Compose app-service runtime hardening is guarded by
`scripts/validate-compose-security.mjs`, which requires `migrate`, `backend`,
`worker`, `scheduler`, and `admin` to run with `init: true`,
`pids_limit: 256`, read-only root filesystems, `no-new-privileges:true`,
`cap_drop: ALL`, and explicit tmpfs writable paths.

The rendered Compose config now passes `VITE_ENVIRONMENT: local` into the admin
build so local Docker can use `http://localhost:8000` while production admin
builds reject localhost, private-address, and non-HTTPS API URLs.

GitHub Actions service health checks now use the configured Postgres database
and user plus Redis `PING`, matching the local Compose health-check intent.

The production admin Nginx config is now checked by
`scripts/validate-admin-nginx-config.mjs`, which verifies the packaged admin
CSP/security headers, requires production HSTS, rejects production localhost,
`http:`, `unsafe-inline`, and `unsafe-eval` allowances, and keeps the local
backend CSP exception limited to `admin/nginx.local.conf`.

Mobile release configuration is now guarded by
`scripts/validate-mobile-release-config.mjs`, which checks that committed Expo
config contains a canonical `https://u.expo.dev/<project-uuid>` EAS Update URL
with no query, fragment, or extra path segments, matching
`expo.extra.eas.projectId`, explicit runtime version configuration,
non-placeholder native iOS/Android app identifiers, EAS CLI 14.0.0 or newer,
remote app version source, internal development/preview distributions,
production auto-increment, a production submit profile, and distinct
preview/production EAS channels before production release.
Post-deploy API smoke checks are now scripted in
`scripts/smoke-production-release.mjs`. The script validates `/health`, `/ready`,
discovery response shape, first-place detail freshness, bounded detail category
labels, safe detail website/phone fields, and can require a fresh provider-backed
discovery source when `SMOKE_REQUIRE_PROVIDER_REFRESH=true` is set. Place-detail
`data_freshness_at` must be within the default 72-hour window set by
`SMOKE_MAX_DATA_FRESHNESS_HOURS`, and future-dated detail timestamps fail the
gate. It also requires each discovery result to include a ranking score and bounded
recommendation reason, at least one bounded category label, an in-radius
`distance_meters` value, and a unique `place_id`; it can fetch one proxied photo
when `SMOKE_FETCH_PHOTO=true` is set. API JSON responses are capped at 1 MiB
before parsing, must advertise an `application/json` or `+json` content type,
and include declared `Content-Length` rejection plus streamed body size checks.
The smoke API base URL must be an origin-only HTTP(S) URL and rejects path
prefixes before any request is sent.
Optional photo fetches are also byte-counted while reading and rejected before
the 8 MiB smoke photo cap can be exceeded. Automatic redirects are disabled for
smoke HTTP requests, so redirected API or photo responses fail the gate instead
of being followed silently. Discovery responses must also include `stale=false`,
so provider-failure fallback results cannot pass the release smoke. When
`SMOKE_OPEN_NOW=true`, every discovery result must also report `is_open_now=true`.
Place-detail photo arrays are capped at 20 entries, and each detail photo must
include a bounded provider photo name, safe URL, bounded optional attribution,
safe optional attribution URI, and positive dimensions when present.
CI checks the script help path so the gate remains executable without real
staging/production credentials.
The script currently passes `node --check scripts/smoke-production-release.mjs`
and `node scripts/smoke-production-release.mjs --help` in this workspace.
Its dependency-free tests cover smoke API and response URL safety, including
credential, `@`, query, fragment, and whitespace rejection where applicable,
plus language, canonicalized category, budget, result-threshold, and filter env
parsing before any deployed API request is made, bounded JSON response reads,
JSON content-type enforcement, invalid UTF-8 rejection, bounded photo response byte reads, manual
redirect mode, stale discovery rejection, open-now result enforcement, plus
launch-city response checks for category labels, distance, duplicate place IDs,
detail freshness recency and future-clock rejection, contact links, phone
numbers, and bounded detail photo metadata:
`node --test scripts/smoke-production-release.test.mjs`.
Backend CLI now exposes `places-admin smoke-ai --confirm-paid-call` for a real
OpenAI structured-output enrichment smoke. It uses bounded factual sample input,
does not persist data, and requires explicit confirmation because it makes a
paid provider request.
The mobile EAS release-config validator has dependency-free coverage for
canonical update URL parsing, EAS project-id matching, placeholder native
identifier rejection, distinct release channels, EAS CLI/app-version source,
development/preview distribution, production auto-increment, and submit profile
requirements:
`node --test scripts/validate-mobile-release-config.test.mjs`.
The release-gate runner is dependency-free and covered by
`node --test scripts/run-release-gates.test.mjs`. It discovers all non-test
`validate-*.mjs` commands in deterministic order and stops at the first failing
gate while reporting the failed command. It also supports `--list`, `--only`
for release-owner focused reruns, and `--skip-lockfiles` for explicitly
running the dependency-free local sweep while generated backend/frontend
lockfiles are still unavailable. Production release runs use the default
strict mode and must not pass `--skip-lockfiles`.
CI workflow validation rejects `--skip-lockfiles` so the local non-lockfile
sweep cannot be introduced into release automation.
CI workflow validation enforces backend/frontend quality and build gates.
CI workflow validation enforces pull_request and pushes to main.
Frontend `package-lock.json` prerequisites are now checked by a dependency-free
validator with focused tests for missing, unsupported, malformed, and stale npm
lockfiles:
`node --test scripts/validate-frontend-lockfiles.test.mjs`. The actual
lockfile gate is `node scripts/validate-frontend-lockfiles.mjs`, which also
verifies lockfile version 3, root dependency metadata against `package.json`,
and locked package entries with resolved URL and integrity metadata for every
direct frontend dependency.
Backend runtime/dev pip lock prerequisites are also explicit and
dependency-free:
`node --test scripts/validate-backend-lockfiles.test.mjs`. The backend Docker
build consumes `backend/requirements.lock`, and backend CI installs with
`-c requirements-dev.lock`; the validator now also requires pinned constraints
for the backend's declared runtime dependencies and dev dependencies, rejects
direct-only constraint files without pinned transitive dependencies, and requires
the dev lock to carry the runtime lock constraint set.
Environment contract drift between root/backend/admin env examples, backend
`Settings` fields, mobile Expo public env references, admin Vite public env
references, Compose runtime/build wiring, and
origin-only frontend API base URL examples/defaults is now checked by
`scripts/validate-env-contract.mjs`, with dependency-free fixture coverage in
`node --test scripts/validate-env-contract.test.mjs`.
Backend release configuration policy is checked by
`scripts/validate-backend-release-config.mjs`, with dependency-free fixture
coverage in `node --test scripts/validate-backend-release-config.test.mjs`.
The check guards staging/production fail-closed validation for provider keys,
JWT secrets, bounded JWT issuer and token lifetimes, HTTPS API/OTLP URLs, valid
password-free HTTPS Sentry DSNs, credential-free operational URLs, TLS
PostgreSQL/Redis settings, CORS origins, placeholder secret detection, and
stable operator-facing CLI errors that do not dump raw exception text.
Full-stack observability wiring is checked by
`scripts/validate-observability-contract.mjs`, with dependency-free fixture
coverage in `node --test scripts/validate-observability-contract.test.mjs`.
The check keeps backend Sentry initialization, OpenTelemetry OTLP export,
FastAPI instrumentation, mobile Sentry initialization, admin Sentry
initialization, and HTTPS Sentry DSN helper boundaries wired in.
Analytics privacy and retention wiring is checked by
`scripts/validate-analytics-contract.mjs`, with dependency-free fixture
coverage in `node --test scripts/validate-analytics-contract.test.mjs`. The
  check keeps backend/mobile event type alignment, anonymous-session validation,
  coordinate rounding, metadata bounds, global-event privacy, actor-wide and
  place-scoped analytics rate limits, public-place event acceptance, mobile
  dropping place ids from global-only events and invalid place-linked events
  before submission, mobile place-detail time-spent caps, implicit
  personalization affinity inputs, trending inputs, database constraints, and
  bounded, observable retention cleanup with a supporting `created_at` index
  wired in.
Account deletion privacy wiring is checked by
`scripts/validate-privacy-contract.mjs`, with dependency-free fixture coverage
in `node --test scripts/validate-privacy-contract.test.mjs`. The check keeps
the authenticated delete-account route, fail-closed write limit, repository
PII cleanup, deleted-user auth guards, bounded bearer access-token header
normalization before JWT parsing, active refresh-token row locking,
deleted-state database constraint, mobile local-data clearing order, and
privacy documentation aligned.
AI grounding and structured-output wiring is checked by
`scripts/validate-ai-contract.mjs`, with dependency-free fixture coverage in
`node --test scripts/validate-ai-contract.test.mjs`. The check keeps OpenAI
optional for core discovery, missing-place enrichment skipped when OpenAI is
absent, bounded provider-fact prompt input, no-invented-facts prompting, strict
JSON schema output, source-field attribution, normalized opening-hours prompt
facts, OpenAI response redirect rejection, JSON content-type enforcement,
persistence constraints, and paid-call smoke safety wired in.
Provider integration safety is checked by
`scripts/validate-provider-contract.mjs`, with dependency-free fixture coverage
in `node --test scripts/validate-provider-contract.test.mjs`. The check keeps
Google Places field-mask cost controls, Redis daily budget reservation,
provider metric labels, provider schema bounds, provider URL encoding, bounded
payload normalization, control/whitespace-normalized provider opening-hours
text, fail-closed queued refresh place-id parsing, typed provider-refresh
dispatch failure logging with bounded place IDs, Google Places JSON response
redirect/content-type rejection, fail-closed malformed nearby search result
parsing, fail-soft place refresh provider cleanup after paid details calls, and
photo-proxy content safety wired in.
Discovery ranking and recommendation wiring is checked by
`scripts/validate-discovery-ranking-contract.mjs`, with dependency-free fixture
coverage in `node --test scripts/validate-discovery-ranking-contract.test.mjs`.
The check keeps deterministic score weights, hard filters, temporary-closure
downgrades and open-now exclusion, closing-soon and opening-later hour proximity
scoring, low-rated non-landmark filtering with landmark and hidden-gem
exceptions, few-review quality downgrades with hidden-gem exceptions,
provider-confidence and admin-reviewed enrichment quality boosts, open-report
quality penalties backed by repository open-report counts, category diversity,
generic uncurated-place tourist relevance downgrades, recommendation reasons,
travel-pace visit-duration boosts and explanations, explicit
food-restriction metadata boosts without filtering unknown places, discovery
cache-key inputs including mutable report-state tokens, provider refresh
fallback, fail-soft provider cleanup after paid search, walkable radius caps,
tourist attribute filters, bounded discovery cache TTL/provider stale-window
settings, and discovery request/response bounds, plus
recoverable-only mobile discovery query retries wired in.
Smart Itinerary Lite route planning is checked by
`scripts/validate-itinerary-contract.mjs`, with dependency-free fixture
coverage in `node --test scripts/validate-itinerary-contract.test.mjs`. The
check keeps saved-place deduplication, nearest-stop ordering, route stop caps,
walking/transit estimates with invalid speed/buffer rejection, bounded
travel-time display labels, closed-place warnings, clear invalid-route feedback,
mode-specific directions-tap analytics, safe Google Maps directions URLs,
line-bounded saved collection row/tab labels, backend saved-list joined
PlaceRecord reads without per-place lookups, and
recoverable-error-only saved-place cache fallback wired in.
Mobile UI display formatter safety is checked by
`scripts/validate-mobile-ui-formatters.mjs`, with dependency-free fixture
coverage in `node --test scripts/validate-mobile-ui-formatters.test.mjs`. The
check keeps distance, rating/review-count, price-level, visit-duration, and
display/text labels from rendering missing, non-finite, negative, unsafe,
non-integer, out-of-range, oversized, blank, or malformed values, keeps
discovery filter, discovery onboarding, and preferences chip labels
line-bounded, requires the discovery smart-filter bar to expose the plan's
Near me, Open now, Free, Walkable, Top rated, Hidden gems, Food, Culture,
Views/photos, Nightlife, Family, Rainy day, Romantic, and Short visit controls,
keeps preferences free-form text input caps, accessibility note
draft caps, and comma-list draft normalization tied to schema-owned bounds,
caps custom collection draft input with the shared saved collection-name limit,
caps account email/display-name/password draft input with shared auth limits,
requires accessible labels and hints on mobile manual-location, auth,
preference, custom-collection, and report-description text inputs,
keeps shared button, empty-state, discovery location subtitle, and account
inline-error text line-bounded, guards discovery/detail category-label schema
bounds, requires auth avatar URLs and provider attribution/website links to use
public external URL schemas while API photo proxy URLs remain local-capable,
keeps place-card ratings/facts and place-detail header facts, tags,
fact cards, section titles, report chips, collection chips, and rating chips
line-bounded, requires map/detail place text to use the shared bounded
control/whitespace-normalizing text snippet formatter, including place-detail
body sections, facts, practical notes, opening-hour lines, and phone labels,
requires discovery cards to visibly label practical notes and recommendation
reasons as "Why recommended",
requires bounded accessible labels and hints for discovery filter chips, discovery
onboarding chips/actions, clustered discovery map markers and category legends,
map preview links, discovery
place-card actions, saved route/collection controls, account/preference form
actions, shared buttons and text inputs, and place-detail links/chips plus directions/save/share/custom-list/report actions, and requires the account
screen to render account identity text through the shared bounded text snippet
formatter and auth-provider labels through the shared bounded display-label
formatter instead of exposing raw API values. Mobile account, preferences,
discovery, place-detail, and saved-place error surfaces also format unexpected
error messages through the same bounded text snippet helper before rendering or
alerting.
Secret hygiene is checked by `scripts/validate-secret-hygiene.mjs`, with
dependency-free fixture coverage in
`node --test scripts/validate-secret-hygiene.test.mjs`. The check scans text
source/config/docs for high-confidence private key, cloud token, and provider
API-key patterns, and verifies env examples keep provider, admin bootstrap, and
telemetry secret values blank or approved placeholders.
Runtime manifest drift is checked by `scripts/validate-runtime-manifests.mjs`,
with dependency-free fixture coverage in
`node --test scripts/validate-runtime-manifests.test.mjs`. The check keeps the
backend Python metadata on Python 3.12, requires backend dev tooling metadata
for `ruff`, `mypy`, and `pytest`, and requires mobile/admin package manifests
to declare Node 22, npm 10, and the exact CI quality/build scripts.
Backend migration schema drift is checked by
`scripts/validate-backend-migration-schema.mjs`, with dependency-free fixture
coverage in `node --test scripts/validate-backend-migration-schema.test.mjs`.
The check ensures SQLAlchemy model table names, mapped column names, foreign
keys, explicit constraint names, explicit index names, and PostGIS usage are
represented by committed Alembic revision files before backend dependencies are
installed. It also rejects missing or duplicate Alembic revision ids, dangling
`down_revision` references, multiple migration heads, missing or pass-only
downgrade functions, and downgrades that fail to drop tables or indexes created
by the same revision.
API contract drift is checked by `scripts/validate-api-contract.mjs`, with
dependency-free fixture coverage in
`node --test scripts/validate-api-contract.test.mjs`. The check verifies
plan-required backend endpoints are registered, backend routers are included
from `backend/app/main.py`, and mobile/admin `apiRequest(...)` paths map to
known backend routes, including dynamic UUID path segments and optional query
strings. Frontend template API paths reject raw or generic dynamic
interpolation and only accept `uuidPathSegment(...)` path parameters plus a
terminal normalized query suffix, so unsafe path construction cannot be hidden
from the route-contract check.
Backend authorization policy drift is checked by
`scripts/validate-backend-authz-contract.mjs`, with dependency-free fixture
coverage in `node --test scripts/validate-backend-authz-contract.test.mjs`.
The check maps each backend route to an explicit public, optional-user,
authenticated-user, or admin policy and rejects new routes without a policy.
Backend route rate-limit policy drift is checked by
`scripts/validate-backend-rate-limit-contract.mjs`, with dependency-free
fixture coverage in
`node --test scripts/validate-backend-rate-limit-contract.test.mjs`. The check
requires the global rate-limit middleware and maps every backend route to an
explicit none, global, auth, write, or endpoint-specific rate-limit policy.
Backend route output validation is checked by
`scripts/validate-backend-route-responses.mjs`, with dependency-free fixture
coverage in `node --test scripts/validate-backend-route-responses.test.mjs`.
The check requires backend routes to declare `response_model`, use
`status_code=204`, or explicitly return a raw `Response` for non-JSON payloads;
it also requires unhandled exceptions to be captured to Sentry and returned as
stable public envelopes, and framework HTTP errors such as 404/405 to avoid
FastAPI's default `detail` response shape. The same check rejects public
`ApiError` messages built from raw exception text.
Backend Pydantic schema strictness is checked by
`scripts/validate-backend-schema-contract.mjs`, with dependency-free fixture
coverage in `node --test scripts/validate-backend-schema-contract.test.mjs`.
The check rejects direct `BaseModel` use outside the shared `StrictModel`
implementation and verifies `StrictModel` uses `ConfigDict(extra="forbid")`.
Frontend Zod object schema strictness is checked by
`scripts/validate-zod-strict-schemas.mjs`, with dependency-free fixture
coverage in `node --test scripts/validate-zod-strict-schemas.test.mjs`. The
check rejects production `mobile/src` and `admin/src` `z.object(...)` schemas
that omit `.strict()`, while ignoring test-only fixture schemas.
Admin UI response-schema/display/text/number/timestamp/metadata hardening is checked by
`scripts/validate-admin-ui-schemas.mjs`, with dependency-free fixture coverage
in `node --test scripts/validate-admin-ui-schemas.test.mjs`. The check guards
admin user email/display-name response bounds, shared auth email request limits,
admin login email/password draft input caps, credential-state clearing after
session transitions, and refresh-token revocation on admin token-storage failure, admin place category-label
trimming, deduplication, item length bounds, and
bounded provider category arrays plus shared status/provider/report display-label
length, separator sanitization, title-casing, bounded and
control/whitespace-normalized login-error and report text snippets,
bounded and layout-constrained moderation-card place names, addresses, statuses,
and action errors, layout-constrained quality metric cards, bounded quality-dashboard
place names and city labels, bounded audit IP-address display, truncation or
wrapping constraints for report, quality, and audit table cells, bounded integer/decimal
formatting, bounded admin moderation free-form text/list and numeric input strings,
control/whitespace-normalized opening-hours schema text, normalized place-filter
input state and query keys, backend admin pending/filtered place-list joined
PlaceRecord reads without per-place lookups, shared UTC timestamp formatting,
bounded audit metadata display, contextual accessible labels for admin auth,
moderation, report, and provider-refresh actions, provider refresh controls
disabled with a visible warning when the Google Places daily provider budget
status is loading, unavailable, or exhausted, and route usage before admin
dependencies are installed.
Source artifact hygiene is checked by `scripts/validate-source-artifacts.mjs`,
with dependency-free fixture coverage in
`node --test scripts/validate-source-artifacts.test.mjs`. The check rejects
compiled Python bytecode plus Python test/linter cache directories and common
local metadata files from the source tree. It also rejects dependency folders,
virtual environments, frontend build outputs, Expo/Vite/Turbo caches, and
coverage artifacts before they can be kept in source.
Ignore policy hygiene is checked by `scripts/validate-ignore-policy.mjs`, with
dependency-free fixture coverage in
`node --test scripts/validate-ignore-policy.test.mjs`. The check requires
generated dependency/cache/build/artifact patterns in `.gitignore` while
rejecting ignore rules that would exclude backend pip lockfiles or frontend
`package-lock.json` files.
Architecture documentation is checked by `scripts/validate-architecture-docs.mjs`,
with dependency-free fixture coverage in
`node --test scripts/validate-architecture-docs.test.mjs`. The check keeps
runtime components, discovery data flow, real-provider policy, and retrieval-
grounded AI policy aligned in `docs/architecture.md`.
Privacy and security documentation is checked by
`scripts/validate-privacy-security-docs.mjs`, with dependency-free fixture
coverage in `node --test scripts/validate-privacy-security-docs.test.mjs`.
The check keeps location minimization, auth/token handling, account deletion,
API protection, admin security, and secret policy aligned in
`docs/privacy-security.md`.
README release guidance is checked by `scripts/validate-readme.mjs`, with
dependency-free fixture coverage in `node --test scripts/validate-readme.test.mjs`.
The check keeps the public setup guide aligned with the dependency-free gate
list, lockfile prerequisites, runtime service requirements, smoke commands, and
documentation links.
Deployment-guide release guidance is checked by
`scripts/validate-deployment-docs.mjs`, with dependency-free fixture coverage in
`node --test scripts/validate-deployment-docs.test.mjs`. The check keeps local
setup gates, Compose/admin bootstrap commands, staging/production infrastructure
requirements, mobile EAS setup, provider budget controls, and smoke options
documented in `docs/deployment.md`.
Verification-guide release guidance is checked by
`scripts/validate-verification-docs.mjs`, with dependency-free fixture coverage
in `node --test scripts/validate-verification-docs.test.mjs`. The check keeps
available local verification, blocked-environment evidence, and production
release requirements aligned in `docs/verification.md`.
Production-readiness audit coverage is checked by
`scripts/validate-production-readiness-audit.mjs`, with dependency-free fixture
coverage in `node --test scripts/validate-production-readiness-audit.test.mjs`.
The check keeps `docs/production-readiness-audit.md` aligned with evidence
rows, local verification, remaining release gates, and the completion decision.
Dependency update automation is checked by
`scripts/validate-dependabot-config.mjs`, with dependency-free fixture coverage
in `node --test scripts/validate-dependabot-config.test.mjs`. The check keeps
Dependabot enabled for GitHub Actions, backend Python packages, mobile/admin
npm packages, and backend/admin Docker base images on a weekly schedule.
CodeQL static analysis wiring is checked by `scripts/validate-codeql-workflow.mjs`,
with dependency-free fixture coverage in
`node --test scripts/validate-codeql-workflow.test.mjs`. The check keeps a
weekly, pull-request, and main-branch CodeQL workflow enabled for Python and
JavaScript/TypeScript with the required `security-events: write` permission and
pinned CodeQL actions.
Production release process coverage is checked by
`scripts/validate-release-runbook.mjs`, with dependency-free fixture coverage in
`node --test scripts/validate-release-runbook.test.mjs`. The check keeps
`docs/runbooks/production-release.md` present with approval, backup, migration,
smoke-test, launch-city coordinate/minimum-results, ranked-result score/reason
checks, city-quality review, monitoring, EAS update, and rollback evidence
requirements.
Pull request review coverage is checked by `scripts/validate-pr-template.mjs`,
with dependency-free fixture coverage in
`node --test scripts/validate-pr-template.test.mjs`. The check keeps
`.github/pull_request_template.md` focused on verification, migrations,
dependency lockfiles, mobile EAS release configuration, configuration,
privacy/security, provider cost, observability, release impact, rollout, and
rollback evidence.
CI workflow security and runtime setup is checked by `scripts/validate-ci-workflow.mjs`,
with dependency-free fixture coverage in
`node --test scripts/validate-ci-workflow.test.mjs`. The check requires the
workflow to use top-level `contents: read` permissions, cancel superseded runs
by workflow/ref concurrency, set bounded job timeouts, pin Python 3.12 for the
backend job, pin Node 22 for Node-based jobs including Docker image validation,
run the hardened backend/frontend lockfile validators inside backend, mobile,
admin, and Docker jobs before installers or image builds, and keep the full
production-config validator suite wired in, including lockfile, EAS
release-config, admin UI schema/display/text/number/timestamp/metadata, smoke-script, static architecture, backend
backend/frontend quality and build,
migration schema, source artifact, secret, runtime, Docker, Compose, environment-contract,
runbook, Dependabot, CodeQL, and pull-request-template gates plus Docker
config/build gates.
Release gate coverage is checked by
`scripts/validate-release-gate-coverage.mjs`, with dependency-free fixture
coverage in `node --test scripts/validate-release-gate-coverage.test.mjs`. The
check requires every non-test `scripts/validate-*.mjs` gate to be listed in
`README.md`, `docs/deployment.md`, `docs/runbooks/production-release.md`, and
`.github/workflows/ci.yml`, so new production validators cannot be omitted from
operator-facing gate lists.
Admin Nginx security headers are also checked by
`scripts/validate-admin-nginx-config.mjs`, with dependency-free fixture coverage
in `node --test scripts/validate-admin-nginx-config.test.mjs`.
Docker build context hygiene is checked by
`scripts/validate-docker-contexts.mjs`, with dependency-free fixture coverage in
`node --test scripts/validate-docker-contexts.test.mjs`. The check requires
backend/admin `.dockerignore` files to exclude env files, dependency folders,
cache directories, logs, local database files, and other noisy build artifacts.
Dockerfile runtime hardening is checked by `scripts/validate-dockerfiles.mjs`,
with dependency-free fixture coverage in
`node --test scripts/validate-dockerfiles.test.mjs`. The check requires the
backend image to use locked no-cache pip installs, avoid Python bytecode in the
runtime container, keep compiler/development packages out of the runtime stage,
install the `curl` healthcheck dependency with apt cache cleanup, run as
`appuser`, and the admin image to require `package-lock.json`, install with
`npm ci`, validate `VITE_API_BASE_URL` as an origin-only URL and public HTTPS
outside local/test before building static assets, and run Nginx as `nginx` on
unprivileged port `8080`. The admin Docker build-time API URL validation is
part of the dependency-free Dockerfile gate.
Compose runtime hardening is checked by
`scripts/validate-compose-security.mjs`, with dependency-free fixture coverage
in `node --test scripts/validate-compose-security.test.mjs`. The check requires
`init: true`, `pids_limit: 256`, read-only root filesystems, capability
dropping, no-new-privileges, and tmpfs writable paths for Python scratch space
and Nginx runtime/cache/log directories.
Static architecture checks are now scripted in
`scripts/validate-static-architecture.mjs`, covering production TypeScript
`any` usage, React class components, unexpected non-route frontend default
exports, thin non-layout Expo route files, production
TODO/FIXME/not-implemented markers, fake/mock provider patterns, direct
frontend `fetch` calls outside shared API clients, broad TypeScript, ESLint, or
Python suppression comments, production debug output such as frontend
`console.*`/`debugger` and backend `print(...)` outside the CLI, and database
commits or direct repository construction inside backend HTTP router bodies.
Repository construction remains allowed only in service dependency factories,
and routers are not allowed to reach through services to repositories. The
static guard also rejects raw frontend `Error.message` rendering before UI
display and prevents admin UI components from writing access/refresh tokens
outside the shared API client, enforces fail-soft admin token storage helpers
inside that client including blocked access to the browser storage object,
enforces fail-soft admin auth-expired event dispatch and listener
subscriptions, enforces immediate local admin-session cleanup before server
logout waits plus fail-soft admin logout reloads, enforces fail-soft
mobile SecureStore session helpers, and rejects direct mobile native URL opens,
direct native text sharing outside the shared bounded share helper, direct
NetInfo subscriptions outside the shared fail-soft network helper, and raw
mobile `localStorage` imports/calls outside the shared fail-soft storage
helpers.
The script has dependency-free fixture coverage in
`node --test scripts/validate-static-architecture.test.mjs` and currently
passes with `static_architecture_ok`.

The backend Dockerfile now uses a builder stage and a separate runtime stage so
compiler/build packages are not carried into the API runtime image. CI also
guards the runtime `PYTHONDONTWRITEBYTECODE=1` setting so Python bytecode is not
written inside app containers.
The packaged admin Docker image now serves Nginx as the non-root `nginx` user on
container port `8080`; local Compose still exposes it at `http://localhost:5173`.
The app-owned Compose services share `init: true`, `pids_limit: 256`, read-only
root filesystems, `no-new-privileges:true`, and `cap_drop: ALL`; Postgres and
Redis keep their upstream image defaults.
Compose runtime topology is also guarded dependency-free:
`scripts/validate-compose-runtime.mjs` keeps PostGIS, Redis persistence,
one-shot migrations, backend app-factory startup/readiness, and admin build
args/dependencies aligned before image builds.

Backend API security/privacy headers are centralized in
`backend/app/core/security_headers.py`, with focused tests in
`backend/tests/test_security_headers.py`. The dependency-free
`scripts/validate-backend-security-headers.mjs` check also guards middleware
installation, baseline API headers, production HSTS/CSP, no-store cache
headers, and the UUID-only place-photo proxy cache exception before backend
dependencies are installed.
Backend public error envelopes now sanitize and bound error codes/messages,
normalize application error status codes to valid HTTP error statuses,
collapse control characters and whitespace in public messages before bounding,
validation failures and framework HTTP errors use stable public envelopes,
unhandled exceptions are captured to Sentry and returned as stable
`500 internal_server_error` envelopes, invalid query helpers use stable public
messages instead of raw exception text, and mobile/admin API clients reject
malformed or oversized backend error envelopes before surfacing them to UI
state. The mobile/admin API clients also collapse control characters and
whitespace in public API error messages before UI display, and their direct
client error constructors normalize and bound message, code, and status fields
before downstream UI or retry logic can consume them. Mobile/admin API clients
also skip malformed, non-JSON content-type, or oversized JSON response bodies
before schema parsing, reject declared oversized JSON responses from
`Content-Length` before reading the body, convert malformed successful response
payloads into stable `invalid_response` client errors instead of raw schema
exceptions, and reject unserializable or oversized JSON request bodies before
fetch. Mobile/admin API clients also disable automatic redirects for API
requests so credentials and response parsing do not follow unexpected redirect
targets, and mobile/admin fetch failures are normalized into bounded timeout or
network client errors without assuming `DOMException` exists before retry/UI handling.
Mobile/admin API wrappers validate and canonicalize UUID path segments before
building dynamic place/report routes, and analytics place IDs are validated,
omitted for global-only events, or rejected before submission for place-linked
events.
Backend write-path request bodies are capped before route parsing and return a
stable `413 request_body_too_large` public error envelope when the declared or
streamed body exceeds the API limit, or when the client disconnects before a
complete write-path body can be replayed safely.
This is guarded before backend dependencies are installed by
`scripts/validate-backend-request-limits.mjs`, with dependency-free fixture
coverage in `node --test scripts/validate-backend-request-limits.test.mjs`.
Backend request/provider/AI contract schemas now fail closed on unknown JSON
fields through a shared strict Pydantic model configuration.
Frontend request schemas now mirror that boundary for mobile auth,
saved-place, report, discovery coordinates/filters, preference updates, admin
moderation, enrichment, metadata, and report-status mutations, while response
schemas remain additive-tolerant where useful.
Mobile preference responses now strip additive server fields while preference
updates keep the same strict editable-field boundary. This is guarded by
`scripts/validate-preferences-contract.mjs`, with dependency-free fixture
coverage in `node --test scripts/validate-preferences-contract.test.mjs`.
Backend API schemas for discovery, analytics, provider/place data, admin
scores, trending scores, and AI prompt inputs now explicitly reject `NaN` and
infinite float values. Repository numeric conversion also drops non-finite
persisted place numbers before ranking/response construction. Database
constraints now reject PostgreSQL numeric `NaN` values for stored place ratings
and internal scores, enrichment scores, analytics event coordinates, and
trending scores. The admin frontend and mobile frontend also reject non-finite
discovery, place-detail, admin score, and trending-score response or mutation
values before rendering or submission.
Backend test configuration now assigns explicit test database, Redis, JWT, and
provider-key environment values in `backend/tests/conftest.py` instead of
depending on ambient developer or CI environment variables.
Rate-limit client identifiers now trim, IP-validate, canonicalize, and bound
direct and trusted forwarded client values before they are used in Redis keys,
falling back to `unknown` for malformed, non-IP, scoped, or oversized
identifiers.
The Redis rate-limit key prefix is now bounded and restricted to key-safe
letters, numbers, dots, underscores, and hyphens at configuration load time.
The shared Redis rate-limit primitive now reserves requests with a single Redis
script, applies the limiter TTL in the same operation, repairs missing TTLs on
legacy counters, deletes corrupted or negative counter values before
reservation, and rejects over-limit attempts without incrementing counters
further.
Nearby discovery now enforces a Redis-backed per-user/session/IP throttle
before cache reads, database search, or paid provider refresh work. The
`discovery_rate:*` limiter key hashes the actor identity so raw anonymous
session ids are not written into Redis keys or mixed with discovery response
cache keys. Discovery throttling fails closed when Redis cannot enforce the
limit, preventing limiter outages from opening the paid provider path.
Place-report and photo-proxy route-level limiter keys now hash actor and place
identity values, keeping raw user IDs, client IPs, and place IDs out of Redis
limiter keys.
Auth, discovery, report, and analytics event ingestion now use the shared Redis
rate limiter in fail-closed mode, rejecting or dropping sensitive write-path
requests when Redis cannot enforce limits while leaving normal user-facing
request rate limiting fail-open for availability. Analytics event ingestion
also applies an actor-wide per-minute cap before the existing event/place cap,
reducing cross-place event spraying from a single user or anonymous session.
The global request limiter hashes validated client identifiers before building
Redis keys, so raw client IPs are not written into limiter keys or emitted in
limiter-unavailable warning logs.
Auth refresh and logout endpoints now also use fail-closed route-level limits
with hashed client IP components and case-sensitive hashed refresh-token
subjects, so raw client IPs and submitted tokens are not written to Redis keys
and token casing is preserved for limiter buckets.
Auth token-issuing and token-revocation writes now commit inside `AuthService`,
including the refresh-token reuse revocation path, and active refresh-token rows
are locked during rotation while auth routes remain focused on HTTP dependency
injection and fail-closed auth rate limits. Guest account upgrades also
row-lock and re-check the current user before credentials are written, and
registration rolls back duplicate-email database uniqueness races into the
stable `409 email_exists` API response. Login and refresh now re-lock the user
row before issuing a new refresh token, and account deletion locks the same user
row before deleting refresh tokens, preventing concurrent token issuance from
surviving account deletion. Saved-place, preference, authenticated analytics,
authenticated report, and audited admin mutations also take the same active-user
row lock before writing user-linked data, so in-flight writes cannot recreate
user-owned rows or audit actor links after account deletion commits.
Saved-place save/unsave mutations, preference updates, account deletion,
admin place/report mutations, and admin provider refreshes now use shared
fail-closed per-user write limits with hashed user-id buckets before database
writes or provider calls.
Admin moderation, enrichment, metadata, and report-status writes now commit
through `AdminService` after their audit-log records are queued.
Admin list, report, quality-metric, stale-provider, trending, and audit-log
read endpoints now delegate response assembly through `AdminService`.
Admin provider-refresh writes now commit through `PlacesService` after the
provider refresh audit-log record is queued.
Public photo proxy requests now enforce fail-closed client/place/photo Redis
limits with hashed photo resource-name buckets before stored-photo validation,
database lookup, or outbound Google media requests.
Backend readiness checks now require a successful Redis ping response, bounded
Redis and database probe time, database connectivity, and an exact match between
the database's Alembic revision set and the repository migration heads before
`/ready` reports success.
This is guarded before backend dependencies are installed by
`scripts/validate-backend-readiness.mjs`, with dependency-free fixture coverage
in `node --test scripts/validate-backend-readiness.test.mjs`.

Mobile/admin auth clients now keep sessions intact on transient refresh
failures and only clear stored tokens when refresh is rejected with `401` or
`403`. They also share one in-flight refresh request across parallel
authenticated `401` responses, preventing normal request bursts from reusing a
rotated refresh token. Mobile auth bootstrap also has a timestamped cached-user
fallback for recoverable network, timeout, rate-limit, and server startup
failures; malformed, future-dated, expired, or legacy raw cached-user entries
are cleared before fallback use. The bootstrap path now requires a complete
access/refresh token pair before using `/auth/me` or the cached-user fallback,
clearing partial legacy SecureStore sessions and creating a new guest session
instead. Local client validation errors do not use the cached-user fallback.
Session writes are also serialized, and logout/account-deletion/auth-expiry
paths invalidate in-flight bootstraps so stale guest-session or cached-user
async work cannot restore tokens or user state after a session has been
cleared.
The shared mobile session helpers now fail closed when SecureStore token reads
throw, ignore delete failures during cleanup, and clear partial credentials
before returning a stable storage-failure error when token writes fail. The
auth-expired notifier also isolates failing UI subscribers so one listener
cannot block the remaining logout/session-reset observers.
The admin auth-expired browser notification is best-effort, so blocked event
construction, dispatch, listener registration, or listener cleanup cannot
prevent token cleanup or replace stable refresh errors. Admin logout reloads
are also best-effort after local session cleanup. The admin root validates the
`#root` element before mounting React, and `scripts/validate-admin-ui-schemas.mjs`
guards that bootstrap contract.
The intended behavior is covered by focused tests in
`mobile/src/shared/api/client.test.ts`,
`mobile/src/shared/api/clientRefresh.test.ts`,
`mobile/src/shared/api/session.test.ts`, `admin/src/api/client.test.ts`,
`mobile/src/modules/auth/auth.api.test.ts`,
`mobile/src/modules/auth/auth.store.test.ts`,
`mobile/src/modules/auth/authCache.test.ts`, and
`mobile/src/modules/places/placeCachePolicy.test.ts`, but those tests cannot
run in this workspace until frontend dependencies are installed.

User display names are trimmed and length-bounded at backend registration,
admin bootstrap, repository write, and response-schema boundaries. User avatar
URLs are restricted to HTTP(S) URLs without embedded credentials at the backend
response boundary. The admin bootstrap and repository write paths now share
email-address validation with auth request/response schemas. The mobile account
form caps email, display-name, and password draft state with the same shared
auth limits before submission and clears the password draft after failed account
requests. The `users` table
has matching email, display-name, credential-free avatar URL, Argon2
password-hash, and auth-state constraints, so
direct persistence writes cannot create active email users without a normalized
email/Argon2 password hash, guest users with account credentials, malformed
stored password hashes, duplicate active emails, or deleted users retaining
identity fields.
Admin bootstrap passwords are also rejected before hashing when they are
missing, short, whitespace-containing, placeholder, example, or test-style
values; admin bootstrap email/display-name and AI smoke input failures now use
stable operator messages instead of raw validator exception text, and
`scripts/validate-backend-release-config.mjs` guards that CLI boundary.
Mobile/admin user response schemas reject overlong emails, blank, untrimmed, or
overlong display names, and unsafe avatar URL schemes or credential-bearing
URLs. Mobile/admin auth requests now normalize and bound email fields, bound
password length, and cap account-form input lengths before calling auth
endpoints; mobile registration also normalizes and bounds display names before
submission. Mobile account identity display is passed through the shared text
snippet formatter before rendering. Mobile account actions guard duplicate
login, registration, guest-mode, and account-deletion submissions, including
the preferences screen's account-data deletion entry point.

Mobile discovery caches are now timestamped and capped by
`DISCOVERY_CACHE_MAX_AGE_MS` in `mobile/src/modules/discovery/discoveryCache.ts`.
Discovery, place-detail, and saved-place freshness helpers reject negative,
fractional, future-dated, and expired cache timestamps before offline fallback.
Cached stale discovery responses now show the same stale-result notice as live
stale responses. Cached discovery results are now shown only while refresh is in
progress or after recoverable network, timeout, rate-limit, and server failures,
so stale discovery results do not mask local client validation, request, auth,
or schema failures.
Mobile query online status and the discovery screen's offline state now
subscribe through a shared fail-soft NetInfo helper. The discovery screen treats
both disconnected and internet-unreachable states as offline before showing the
poor-network recovery message.
Malformed, oversized, schema-invalid, and expired local discovery cache entries
are removed from MMKV before reuse, while location/filter signature mismatches
are ignored without deleting the last valid cache envelope.
Provider-backed discovery writes now commit inside `DiscoveryService` before
refreshed responses are cached or AI enrichment is queued. Provider client
cleanup failures are logged with a stable exception type and cannot discard
paid search results that were already returned for persistence, keeping the
discovery route focused on HTTP request/response handling.
The local-session cleanup covers the authenticated-user cache plus both legacy
`last_discovery_response_v3:*`, `last_discovery_response_v4:*`,
`last_discovery_response_v5:*`, and current `last_discovery_response_v6:*`
keys.
Mobile MMKV JSON cache reads and writes are now size-bounded before parsing or
persisting authenticated-user, discovery, place-detail, and saved-place cache
envelopes, and cache reads, writes, deletes, session cleanup, and preference
prompt persistence use fail-soft local-storage helpers instead of direct MMKV
calls; static architecture checks reject raw mobile `localStorage` access
outside that helper boundary.
Backend discovery Redis cache payloads are capped at 1 MB before string or byte
cache values are parsed as JSON, and oversized fresh discovery responses are
skipped instead of being written back to Redis. Present Redis cache values that
are empty, oversized, non-text, or invalid UTF-8 are deleted before recomputing
discovery, so corrupted entries do not linger until TTL expiry.
Mobile place-detail caches are now timestamped and capped by
`PLACE_DETAIL_CACHE_MAX_AGE_MS` in `mobile/src/modules/places/placeCachePolicy.ts`;
malformed, future-dated, expired, or legacy raw detail cache entries are ignored
and removed before offline fallback, and local client validation errors do not
use stale detail data.
Mobile saved-place caches are now timestamped and capped by
`SAVED_PLACES_CACHE_MAX_AGE_MS` in `mobile/src/modules/saved/savedCache.ts`;
malformed, future-dated, expired, or legacy raw saved-list cache entries are
ignored and removed before offline fallback. Saved-place cache fallback is now
limited to refresh-in-progress or recoverable network, timeout, rate-limit, and
server failures, preventing stale saved lists from masking local client
validation, auth, or schema failures. Successful save/unsave mutations now
delete the current user's persisted saved-list cache before invalidating the
saved-place query, preventing recoverable fallbacks from restoring pre-mutation
saved data.
Mobile discovery React Query keys and offline cache signatures now share
canonicalized filters, sorted category arrays, normalized language tags, and
effective radius values to avoid tiny GPS jitter, category-order differences,
language-tag casing differences, or distance-filter changes causing avoidable
cache churn or stale result reuse.
Backend and mobile discovery response schemas now cap result arrays at the same
50-item maximum as discovery requests, so cache or provider fallback paths
cannot return unbounded discovery payloads.
Backend discovery Redis cache reads now accept UTF-8 byte payloads as well as
decoded strings, while ignoring invalid byte sequences or non-text cache values
before response-schema validation. Validated cached responses marked
`stale=true` are deleted before recomputing discovery. Provider-failure
database fallbacks are returned with `stale=true` but are not written back to
Redis, so the next request can retry the provider instead of reusing a degraded
fallback for the full discovery TTL.
Backend and mobile discovery category filters now both slug, deduplicate, and
sort category values, so equivalent category sets produce stable request
payloads and backend cache keys. The backend request schema also rejects raw
category arrays above the supported 12-item maximum before normalization.
Inactive `open_now` and `walkable` boolean filters are canonicalized away at
backend and mobile boundaries, preventing off-toggle states from creating
distinct cache signatures. Mobile discovery query keys and persisted cache
signatures now include a bounded, canonical preference signature covering
interests, budget, walking preference, travel pace, language, avoided
categories, food restrictions, and accessibility needs, so preference changes
cannot reuse pre-update local discovery results.
The mobile discovery API wrapper now validates and rounds request coordinates,
result limits, filters, radius bounds, and language tags before sending
nearby-discovery requests. The backend discovery request schema also rounds
accepted coordinates to the same stable 5-decimal precision before
provider/database/cache work, and the provider search-input contract applies
the same precision before paid Google Places calls. Provider category mappings
cover every V1 smart category filter with conservative Google included types
before paid nearby search. The discovery filter bar exposes a visible Near me
control backed by the 1 km radius plus bounded 1.5 km, 2.5 km, 5 km, and 10 km
radius controls, and walkable searches use the
same 1.5 km effective-radius cap as the backend.
Current-location requests distinguish granted, denied, and unavailable native
location outcomes, so temporary native failures are not recorded as permission
denials. Manual location search trims, collapses whitespace, rejects unsafe
URL-like or non-searchable city/address queries before Expo geocoding, and
rejects or rounds non-finite or out-of-range geocoder/current-location
coordinates before discovery state is updated. Selected location labels are
normalized through the shared text snippet formatter before rendering.
The discovery screen also caps manual-location draft state at the same query
length before geocoding and disables duplicate location/geocoder requests while
they are in flight.
`scripts/validate-discovery-ranking-contract.mjs` now guards the first-open
permission explanation, permission grant/denial analytics with unavailable
native-location failures recorded separately as `location_unavailable`, bounded
manual fallback, coordinate validation/rounding, rendered selected-location
labels, and fail-soft network subscription behavior before frontend dependencies
are installed.

Backend place photo proxy helpers reject non-bitmap provider content types and
provider images above the proxy byte cap before returning image data. Google
photo media redirects are followed manually only after the `Location` target is
bounded, HTTPS, credential-free, and under an explicit Google-owned host suffix.
Google provider photo resource names are now trimmed, length-bounded, restricted
to expected `places/.../photos/...` resource paths, filtered during provider
normalization, rechecked before backend photo URL generation, and encoded before
outbound Google media requests.
The public photo proxy also rate-limits photo media fetches before stored-photo
database validation and Google calls, and keeps raw actor, place, and provider
photo resource names out of Redis keys.

Production config permits the core product to run without `OPENAI_API_KEY`;
AI enrichment dispatch and directly invoked missing-place enrichment jobs are
skipped unless the key is configured.
Fail-soft AI enrichment dispatch failures include the exception type in
structured logs so enqueue outages remain machine-filterable without crashing
the request path.
Backend structured warning logs route exception text through bounded redaction
before logging so secret-bearing provider, authorization-header, or datastore errors are not emitted
raw.

AI enrichment output is validated against a structured schema before use, and
the `place_enrichments` table now enforces JSON array shapes and bounds for
`best_for`, `practical_notes`, and `source_fields_used`. Rows marked with AI
confidence must retain at least one source field for attribution. AI provider
responses must be non-redirect JSON content and, along with extracted output
text, are byte/character capped before JSON parsing and schema validation.
AI missing-place enrichment jobs now clamp direct actor and enqueue-time batch
limits to a small positive maximum before querying places for enrichment.
Discovery-triggered enrichment is queued only after provider-backed place writes
commit.
Background Google provider refresh and AI enrichment jobs now commit each
successful external-call result before moving to the next paid call, so a later
item failure or worker crash does not roll back earlier paid-call results.
AI missing-place enrichment also sends a bounded allowlist of provider facts to
OpenAI rather than the full raw provider payload. The AI prompt input model also
trims and bounds place names, categories, addresses, price labels,
normalizes and bounds opening-hours JSON, and bounds provider-fact JSON before prompt serialization, and
malformed enrichment input records are skipped without aborting the whole batch.
AI missing-place enrichment only selects public places that are approved and not
permanently closed, matching discovery, place detail, saved-place, analytics,
personalization, and trending visibility rules.

Backend, mobile, and admin production configuration now reject malformed API
base URLs; backend staging/production `API_BASE_URL` must be origin-only, and
CORS origins must include at least one frontend origin with each configured
value being a valid origin rather than a URL with paths, query strings,
credentials, or fragments. Public backend API and CORS origins also reject
malformed DNS hostnames plus localhost, private, link-local, documentation, and
other non-global IP hosts in release environments.
Backend staging/production configuration also rejects placeholder, short, or
whitespace-containing JWT secrets.
Backend staging/production configuration requires a real Google Places key and
rejects short, whitespace-containing, placeholder, or test-style provider keys.
OpenAI remains optional for core discovery, but configured staging/production
OpenAI keys must pass the same provider-key sanity checks.
Backend staging/production configuration now also requires a valid PostgreSQL
`DATABASE_URL` with an explicit TLS query parameter such as `sslmode=require`
or `sslmode=verify-full`, matching the managed PostGIS release requirement.
Backend staging/production observability configuration now rejects malformed,
insecure, password-bearing, query-bearing, or fragment-bearing Sentry DSNs and
malformed, credential-bearing, or non-HTTPS OTLP exporter endpoints.
Backend runtime identifier configuration trims and bounds `JWT_ISSUER` and
`OPENAI_MODEL`, rejecting blank or whitespace-bearing unsafe identifiers before
token issuance or AI calls use them.
Mobile and admin Sentry initialization now validates configured DSNs before
calling the SDK, ignoring unresolved environment placeholders and rejecting
malformed, non-HTTPS, or password-bearing DSNs.
Full-stack observability wiring is now guarded by a dependency-free contract
validator before backend, mobile, or admin dependencies are installed.

Admin provider refreshes now write audit log entries, and admin mutation
success handlers invalidate related places, quality, stale-provider, and audit
queries. Admin and mobile API schemas now reject invalid timestamp strings for
freshness, trending, and audit fields.
Admin place-list filters now trim blank city filters to `None` and canonicalize
category filters into slug-style category identifiers before repository queries,
so whitespace-only filters do not produce broad `ILIKE` predicates and UI
category labels match stored category keys.
Admin city filters now also escape SQL `LIKE` wildcard characters before
building literal contains searches.
The admin frontend now applies the same place-list filter normalization before
building `/admin/places` query strings, omitting inactive filters and avoiding a
trailing empty query string. Admin place-list React Query keys now use the same
normalized filters, so whitespace and category-casing differences do not fragment
equivalent admin cache entries. Admin place-list city and category inputs are
length-capped at the same frontend schema bounds, and programmatic filter
normalization rejects oversized filters before sending a request.
Admin audit logs now have database constraints for action name format, entity
type format, metadata JSON object shape, canonical Postgres `inet` IP address
values, and user agent length, so direct writes cannot bypass the structured
audit-log contract.
Admin audit writes also normalize request-derived IP and user-agent values
before persistence, including control-character and whitespace normalization
for user agents, with IP addresses required to be canonical IP literals.
Audit action/entity labels, IP addresses, user agents, and metadata are
normalized again at the admin response boundary so malformed, control-bearing,
or oversized audit values cannot overwhelm the audit view. The admin frontend response schema
mirrors these label/context bounds, IP-address validation, and metadata
truncation before rendering audit data, and the audit route sends IP-address
display through the bounded admin text snippet formatter.
Backend/admin quality response schemas normalize and bound trending and
stale-provider place names, cities, categories, provider names, and provider
place IDs before they reach admin quality views. Admin list-style responses for
places, reports, quality details, stale-provider places, and audit logs are
capped at the response-schema and frontend validation boundaries, matching the
route query limits.
Admin editorial tags are trimmed, deduplicated, item-bounded, response-bounded,
and constrained as a capped JSON array on the `places` table.
Admin enrichment and metadata mutation payloads now pass through frontend Zod
request schemas before API calls, trimming optional text, dropping blank list
items, deduplicating bounded tags, and rejecting oversized admin edits before
they reach the backend. The admin moderation form caps free-form enrichment and
metadata inputs using those same schema-owned bounds, and status buttons are
disabled while a moderation action is in flight. Admin moderation numeric input
strings are also bounded before React state updates and submit-time parsing.
Admin place summary/detail response schemas now also trim, drop blanks,
deduplicate, and bound category-label items before rendering moderation panels
or related places, matching the bounded provider-category arrays used by quality
views. Admin moderation, quality, and reports screens use the shared bounded
display-label formatter for status, provider, and report labels instead of
route-local underscore replacement. Admin audit action/entity labels also use
that formatter, audit and freshness dates use the shared bounded UTC timestamp
formatter instead of route-local `Date` rendering, quality counts and trending
scores use shared bounded number formatters instead of route-local numeric
formatting, report descriptions and place names are bounded through a shared
text snippet formatter before table display, audit IP addresses use the same
bounded text display path, and audit metadata display is serialized and bounded
through a shared formatter instead of route-local
`JSON.stringify`.

Backend, mobile, and admin place response schemas now keep generated API photo
proxy URLs on credential-free HTTP(S) so local/test API hosts still work, while
provider website, photo attribution, and mobile/admin avatar links require
public HTTP(S) hosts. That matching backend response filtering prevents unsafe
schemes, whitespace-contaminated URLs, embedded credentials, localhost/private
hosts, and malformed DNS hosts from reaching external image/linking surfaces.
Backend release configuration also rejects embedded-credential operational
HTTP(S) URLs for API base URL, CORS origins, and OpenTelemetry endpoint values.
Mobile and admin API base URL resolvers apply the same credential-free,
root-path, and `@`-free HTTP(S) shape before any fetch calls are constructed.
Mobile and admin API clients also reject non-relative, protocol-relative,
fragment-bearing, or whitespace-contaminated request paths before constructing
fetch URLs.
Mobile place-detail route IDs are normalized through the shared UUID path
helper before detail queries, local cache keys, saved-place mutation payloads,
and analytics events use them, preventing malformed route params from creating
local cache or event identifiers.
User-scoped mobile discovery, preference-prompt, and saved-place cache keys are
also built through a shared cache-key helper that accepts only normalized UUID
user identifiers and returns `null` for malformed local auth state.

Provider place results now validate provider identifiers, provider place IDs,
place names, credential-free provider website URLs, optional city/address text,
and ISO-style country codes before persistence. The `places` table has matching
provider-name, place-name, normalized-name, provider-place-id, country-code,
city/address, price-level, business-status, credential-free website URL, and
provider JSON shape constraints so direct writes cannot bypass the API/provider
boundary.
Provider category labels are normalized into bounded slug-style keys with
duplicates removed, provider photo arrays are capped, and oversized provider
photo attribution text or unsafe attribution URIs are dropped before
persistence.
Provider search input included-type arrays are also normalized, deduplicated,
and capped before Google Nearby Search payloads are built.
The `places` table now also enforces provider category and photo array length
caps with database check constraints, matching the provider normalization caps.
Provider category, photo, editorial-tag, and enrichment JSON arrays also have
serialized-size constraints to limit direct persistence writes.
Backend place response schemas and mobile/admin response validation now apply
the same category, photo, attribution text/URI, generated-photo URL, website
URL, and nearby-related-place bounds before data reaches UI components or
local caches.
Backend, mobile, and admin place summary/detail schemas now trim and bound
required place names, optional detail addresses, summary photo attribution
text, and safe optional photo attribution URIs before those values reach UI
components or local caches.
Backend, mobile, and admin place-detail response schemas also trim,
deduplicate where appropriate, and bound enrichment arrays such as `best_for`
and `practical_notes` before they reach UI surfaces or caches.
Backend, mobile, and admin place summary/detail schemas trim blank persisted
enrichment text to null and enforce the same summary, tourist-appeal,
practical-note, best-time, accessibility-note, and recommendation-reason length
bounds used by AI/admin write paths.
Backend, mobile, and admin place summary/detail schemas also trim and bound
provider `price_level`, and the `places` table now constrains `price_level`
plus `business_status` for direct provider-data writes.
The `place_enrichments` table now has matching database constraints for
summary, tourist appeal, best-time, accessibility-note, and AI-model text
fields, so direct persistence writes cannot bypass the API/AI enrichment text
contract.
Google Place Details requests now percent-encode provider place IDs before
building the outbound path and use an explicit connect/read timeout.
Google Places search and details responses reject unexpected redirects and
non-JSON content types, then stream through a 1 MiB byte cap before JSON
parsing, so provider JSON cannot be buffered or parsed unbounded.
Google Places nearby search treats a missing `places` field as an empty result
set but rejects a present malformed `places` value or non-object array item as
an invalid provider response. Object-shaped search results must also normalize
to complete external places or the provider response is rejected instead of
silently shrinking the result set.
Google provider normalization now stores bounded and control/whitespace-normalized
opening-hours fields plus a bounded provider payload snapshot instead of the full provider response. The
`places` table now constrains opening-hours and raw-provider-payload JSON object
shape plus serialized size, and place detail responses sanitize legacy
persisted opening-hours blobs before returning them.
Mobile and admin place-detail response schemas now normalize opening-hours
payloads to the same bounded `openNow` plus control/whitespace-normalized
weekday-description shape before UI code sees provider or legacy cached data.
Background Google provider refresh jobs cap stale-place batch size, safely fall
back malformed queued batch limits and language codes before issuing provider
detail requests, and drop malformed queued place IDs before async job execution
so invalid actor payloads are bounded and redacted before logging instead of
being retried. Background provider client close failures are also typed-log
fail-soft, so worker cleanup errors do not retry already-committed paid refresh
work.
Manual and admin Google place refreshes also log provider client close failures
with a stable exception type after paid details calls, so cleanup errors cannot
discard already-returned details before persistence.
Backend worker/scheduler wiring is guarded before dependencies are installed by
`scripts/validate-backend-worker-scheduler.mjs`, with dependency-free fixture
coverage in `node --test scripts/validate-backend-worker-scheduler.test.mjs`.
Scheduler enqueue failures are logged with a stable exception type and still
advance the next run to avoid crash loops or hot loops.
Provider metrics Redis labels, failure-log provider labels, and HTTP status
labels are now normalized before key construction, and aggregation ignores
malformed or negative Redis counter values instead of failing or undercounting
the admin quality metrics view.
Provider call metric writes now use a single Redis script that repairs corrupted
or negative counters and missing TTLs before incrementing expiring metrics.
When `GOOGLE_PLACES_DAILY_CALL_LIMIT` is configured, Google Places search,
details, and photo proxy calls reserve against an expiring daily Redis budget
before making paid provider requests and fail closed if the budget cannot be
checked or has been exhausted. The admin quality metrics response and dashboard
surface the configured daily limit and remaining reserved-call budget, while
the backend and admin response schemas reject remaining budget counts without a
configured limit or above that limit. Provider refresh jobs stop scheduled
batches and skip retrying single-place refreshes when that daily provider budget
is unavailable or exhausted. Over-limit attempts are rejected without
incrementing the reserved-call counter further, and corrupted or negative budget
counters plus missing budget TTLs are repaired before reservation and before
admin quality metric reads report remaining reserved-call budget. The
dependency-free provider contract validator guards the budget reservation,
budget telemetry repair, response invariant, field-mask, metric-label,
schema-bound, Google Places redirect/content-type rejection, streamed Google
Places response byte caps, typed provider-refresh dispatch failure logging with
bounded place IDs, and fail-closed malformed nearby search result parsing,
fail-soft provider cleanup for background and service refreshes plus photo-proxy
source wiring before dependencies are installed.

Provider phone numbers are now normalized through a shared safe phone-number
validator before persistence/response use. Invalid persisted phone values are
omitted from place detail responses, the `places` table has a matching phone
format constraint, and mobile/admin response schemas reject malformed phone
numbers before they can reach `tel:` linking. Mobile place-detail link opening
also rechecks HTTP(S) website URLs and normalized `tel:` URLs at tap time.

Place report review flow is checked by `scripts/validate-place-report-contract.mjs`,
with dependency-free fixture coverage in
`node --test scripts/validate-place-report-contract.test.mjs`. The check keeps
public-place validation, second-open-report `needs_review` moderation,
Google-backed refresh enqueueing, and service-owned report commits wired in.
Place reports now enforce description length/trimmed format and
status/resolution timestamp consistency at the database layer, matching the
report API and admin status-transition behavior. Mobile report requests trim
descriptions, omit blank values, reject oversized descriptions before the API
call, and cap the report input length plus report-description form state in the
place-detail screen.
Public report writes now commit inside `PlacesService.report` after
public-place validation and before Google-backed provider refresh dispatch,
keeping the report route focused on HTTP rate limiting and dependency
injection. Place report creation row-locks the reported place before counting
open reports, so concurrent reports for the same place cannot both miss the
second-report `needs_review` transition. When the second open report is created
for a place, the repository marks that place `needs_review` and the service
queues a Google Places refresh for Google-backed records after the report
commit. Before that threshold is reached, nearby discovery still fetches unresolved report counts and applies a bounded
quality-score penalty so first-report signals reduce ranking until the report
is resolved or escalated. Discovery cache keys include a report-state token
derived from open-report count and latest report create/resolve timestamps, and
backend Redis discovery keys avoid user-derived identifiers by varying on
authenticated/guest audience plus explicit and implicit preference signatures
instead of user-id hashes. Mobile report submission clears persisted discovery caches plus invalidates
discovery queries after a successful report. It also evicts the reported
place's persisted detail cache and invalidates that place-detail query so
recoverable network failures cannot resurrect stale pre-report details.
Backend/admin report response schemas trim blank report text to null and bound
report place names and descriptions before moderation data reaches the admin UI.
Public place detail, reporting, and photo proxy flows now require approved
moderation status, matching discovery and saved-place visibility while keeping
pending, hidden, and needs-review records available only through admin review.

Account deletion now goes through `UsersService` before repository persistence,
keeping the route focused on HTTP dependency injection and fail-closed write
limiting. It also removes server-side refresh token rows rather than only
marking them revoked. Analytics events tied to the deleted user now lose their
place link, anonymous session identifier, coordinates, and metadata, preventing
deleted-user behavior from continuing to feed place-linked analytics or
trending inputs. Deleted user rows now reset to the non-admin `user` role, and
the users auth-state database constraint enforces that deleted accounts cannot
retain elevated admin role state.

Refresh token storage now has database constraints for SHA-256 hex token-hash
format, expiry after creation, and revocation timestamps that cannot predate
token creation. JWT payload validation now requires known roles, token issue
time, issuer, expiry, and unique token IDs, and refresh/logout request bodies
trim and bound submitted refresh tokens before hashing or decoding. Mobile and
admin token response schemas mirror the same token length and whitespace bounds
before sessions are cached, and mobile/admin clients reject corrupted legacy
cached tokens before using them in Authorization headers or refresh requests.
Mobile and admin logout requests now parse the submitted refresh token through
shared refresh-token request schemas before sending `/auth/logout`, so malformed
tokens fail before request-body construction.
Mobile `clearSession` clears SecureStore tokens, cached user data, local session
caches, and React auth state before awaiting best-effort server logout, so slow
or failing logout requests cannot keep local credentials active.
When a replacement session is stored, mobile clears previous-user session caches
and publishes the new user before best-effort previous-token logout, so old
session revocation cannot delay local user switching.
If mobile token storage fails while applying a new session, the auth store now
clears tokens, cached user data, local session caches, and React auth state
before rethrowing, and best-effort revokes both the failed new refresh token
and any distinct previous refresh token.
Mobile refresh also clears tokens and emits the auth-expired path when a partial
local session has no refresh token, so an orphan access token cannot keep the UI
authenticated.
Authenticated mobile requests also clear tokens and emit auth-expired when the
access token is missing, so a partial refresh-token-only session cannot keep
local session state alive. This cleanup also runs before anonymous-retry
discovery/report/analytics requests continue without Authorization.
Mobile/admin refresh clients now parse `/auth/refresh` responses as the backend
`TokenResponse` envelope, including `token_type: "bearer"` and the returned user
field, before storing rotated tokens. They also clear local credentials and emit
the auth-expired path when `/auth/refresh` returns a successful HTTP response
with an invalid token envelope, preventing repeated reuse of stale cached tokens.
If storing a valid refreshed token pair fails, mobile clears tokens and emits
auth-expired, while admin clears the local admin session through the fail-soft
auth-expired dispatcher before returning a normalized storage failure.
The admin app also validates both stored access and refresh tokens before
rendering the authenticated shell, clearing the stored admin access/refresh
token pair for missing or invalid legacy values instead of showing a stale
logged-in state. Admin login and refresh now persist admin tokens through the
same shared validation helper instead of component-local `localStorage` writes,
admin login revokes the newly issued refresh token if that storage fails, and
admin logout reads the refresh token through the shared client helper instead
of importing raw storage keys. Static architecture checks reject admin
token-key imports or direct `localStorage` token reads/writes outside that
client boundary and enforce fail-soft admin token storage helpers. Those shared
helpers now fail closed when the browser storage object cannot be accessed or
token reads throw, ignore removal failures, and convert unavailable storage or
write failures into a stable `admin_storage_unavailable` client error after
clearing any partial credentials. Admin auth-expired browser event dispatch is
also fail-soft, and admin roots subscribe through a fail-soft helper, so blocked
event construction, dispatch, listener registration, or listener cleanup cannot
interrupt session cleanup or stable refresh errors. Admin logout buttons clear
the local session before awaiting server logout, share a pending guard so
repeated taps cannot enqueue duplicate logout requests, and the post-cleanup
browser reload is best-effort.
The admin dashboard query client uses a shared recoverable-error-only retry
helper that caps read retries at one attempt with capped exponential backoff for
transport, timeout, rate-limit, and server failures, and disables automatic
mutation retries so moderation writes are not replayed by client defaults.
Focused unit tests also tie the Python token-hash helper to the persisted
lowercase 64-character hex format.

Saved-place collection names are canonicalized into stable slug identifiers at
the backend API boundary, so equivalent names such as `Want To Visit`,
`want_to_visit`, punctuation variants, and extra-spaced variants resolve to the
same collection identifier. The `saved_places` table also has a matching
database check constraint for slug format and length, and the mobile saved-place
response schema rejects non-canonical collection names. Mobile custom collection
input is capped before form state and save/unsave requests use the same slug
normalization before calling the backend. Saved-place list responses and
repository reads are capped at the API boundary, with matching mobile response
validation, to avoid unbounded saved-list payloads. Saved-place queries join
public places before applying the response limit, and saved-place listing now
loads joined place summary records instead of fetching each saved place
separately, so hidden, pending, or permanently closed saved records cannot
crowd out older public saved places. Mobile discovery, place detail, and saved-list
save/unsave controls are disabled while a save mutation is in flight to avoid
duplicate collection writes from repeated taps, successful save/unsave
mutations evict the user-scoped persisted saved-list cache before query
invalidation, and save/unsave failures now surface a user-visible error instead
of failing silently.
Mobile saved-place route planning now filters invalid or non-finite route
coordinates before ordering stops, estimating walking/transit time, or building Google
Maps directions URLs. Travel-time estimates also reject invalid speeds and
negative or non-finite route buffers before rounding to whole minutes.
Route-stop limit warnings are based on valid route stops after invalid
coordinates are dropped, and the route action shows a clear user-facing error
when no valid route can be built. Successful multi-stop route opens use the
global-only `route_directions_opened` analytics event instead of place-level
`directions_tap`.
Mobile discovery cards, place details, and saved-place route planning now share
one Google Maps URL builder that rejects invalid or out-of-range coordinates
before passing URLs to the shared native URL opener, rounds URL coordinates to
stable six-decimal precision, and caps direct multi-stop URL construction while
preserving the final destination. The shared native URL opener validates URL
intent, rejects credentialed, localhost, private-address, and malformed DNS
HTTP(S) targets, checks `Linking.canOpenURL`, and fails soft when native URL
checks or opens throw.
Mobile distance labels now return blank for missing, non-finite, or negative
values before rendering rounded meters or one-decimal kilometers. Mobile rating
labels now reject missing, non-finite, non-positive, or above-5 ratings and
ignore invalid review counts before rendering provider-facing place
cards/details. Mobile price labels now strip provider enum prefixes, sanitize
separators, title-case values, and suppress malformed or oversized values
before rendering place cards/details. Mobile visit-duration labels now reject
missing, non-finite, non-integer, or outside-schema values before rendering
consistent minute, whole-hour, or mixed hour/minute labels. Mobile category,
tag, preference, and collection display labels now share bounded separator
sanitization and title-casing, discovery filter/onboarding/preferences chip
labels, shared button/empty-state text, discovery location subtitles, account
inline errors, place-card ratings/facts, place-detail facts/tags/chips, and
saved collection labels are line-bounded in their compact displays, and
discovery/detail category-label schemas
trimming, deduplicating, and rejecting oversized provider labels.
Mobile discovery-card place names, summaries, practical notes, recommendation
reasons with visible "Why recommended" labels, photo attributions, map marker titles/reasons, detail-header
addresses, detail hero photo attribution, detail overview/tourist-appeal/
best-time/practical/accessibility/opening-hours text, visible phone labels, and
nearby-place names now pass through a shared bounded control/whitespace-normalizing text snippet formatter
before native map, share, card, or detail display surfaces use them. Optional photo attribution links are
opened only after the API schema accepts safe HTTP(S) attribution URIs.
Discovery place cards expose bounded accessible labels and hints for the
details link plus directions, hide, and save actions.
Place-detail directions, save, share, custom-list add, report-submit, and
report-open actions expose bounded place-specific accessible labels and hints
through the shared mobile button component.
Place-detail photo-attribution, website, phone, report-reason, collection, and
rating controls expose explicit accessible labels and hints while continuing to
use bounded display text.
Saved-place route planning and collection filter tabs expose bounded accessible
labels and hints that announce the route stop count or collection count.
Account sign-in, registration, guest-mode, account-deletion, preference-save,
and preference-deletion actions expose explicit accessible labels and hints.
Discovery radius/category filters, current-location search, manual-location
search, map/list toggle, and onboarding save/dismiss controls expose explicit
accessible labels and hints.
Manual-location, account auth, preferences, custom collection, and
report-description text inputs also expose explicit accessible labels and hints.
Mobile discovery map rendering also filters invalid result coordinates before
passing marker data to the native map SDK and clears the selected map preview
when filter or result changes remove that place from the current map results.
Current-location and place markers expose bounded accessible labels and hints,
including category context for recommendations, and selected map previews expose
link semantics with bounded accessible labels and hints before opening place
details. The map renders a line-bounded category legend from the same grouping
helper that assigns marker colors, with slug-normalized tourist groups for
food, culture, nature, views/photos, hidden gems, shopping, family, rainy day,
romantic, nightlife, and other places.
The clustered map remounts with a rounded coordinate key when the active
location changes, so manual city searches and current-location refreshes reset
the native map initial region to the new area.
The place-detail share action now uses a shared native share helper that
normalizes, blank-checks, and length-bounds messages before opening the share
sheet, distinguishes dismissed sheets from completed shares, and fails soft when
native sharing throws. Dependency-free checks keep directions-link inclusion and
completed-share-only analytics wired.

Analytics and discovery anonymous session identifiers are trimmed, length
bounded, restricted to safe identifier characters, and stored analytics events
have a matching database check constraint. The mobile analytics client now
trims valid stored anonymous session ids and regenerates invalid legacy values
before sending events, validates generated anonymous session ids before
persisting them, and drops the local session id instead of throwing when local
storage or UUID generation fails; analytics storage uses the same shared
fail-soft local-storage helpers as mobile cache paths. It also rounds valid
place-linked event coordinates, drops coordinates from global-only events, and
normalizes metadata to the backend key, depth, array, string, JSON-size, and
JSON-compatible value bounds before sending event payloads. The mobile
place-detail screen also caps time-spent seconds at the backend
implicit-affinity weight ceiling before sending `duration_seconds` metadata.
The mobile root layout bridges NetInfo connectivity into TanStack Query's
online manager through the shared fail-soft network helper, so query
retry/resume behavior uses React Native network state across discovery, place
details, saved places, and preferences. Mobile query
defaults now share a recoverable-error-only retry helper that caps read retries
at two attempts with capped exponential backoff for transport, timeout,
rate-limit, and server failures; discovery queries use that same helper, and
mutations do not auto-retry write requests.
The backend analytics request schema also rounds accepted place-linked event
coordinates before service or repository code can use them and rejects
coordinates on global-only events. Location permission grant/denial analytics
events are recorded without coordinates, and native location-unavailable
failures use a separate global-only `location_unavailable` event instead of
being mislabeled as permission denial.
Preference-onboarding completion/dismissal analytics events are recorded with
bounded summary metadata. Discovery success analytics include the response
stale status and dedupe stale/non-stale responses separately, while discovery
failure analytics dedupe with the same preference-aware discovery signature used
by query and cache keys. Analytics
rate-limit Redis keys hash actor and place identity values so raw user IDs,
anonymous session IDs, and place IDs are not written to limiter keys.
Analytics event persistence also now constrains event latitude/longitude ranges,
requires global-only event coordinates to stay null, and requires metadata to
remain a bounded JSON object, matching the API validation while still allowing
account deletion to anonymize historical events.
Analytics event persistence now goes through `AnalyticsService`, keeping
public-place checks and commits out of the route handler. Authenticated admin
traffic is dropped by that service before public-place validation or database
writes, so internal review activity cannot feed analytics, personalization, or
trending signals. Recent duplicate ranking-influencing place events from the
same actor/place/event are suppressed before persistence, reducing repeated-tap
or scripted interaction noise before implicit personalization and the trending
job consume the events; the authenticated and anonymous duplicate lookups are
backed by compound event indexes.
Global-only analytics events now drop `place_id` and coordinate values in the
mobile client before submission and reject any remaining `place_id` or
coordinate values at both API and database boundaries, while place-linked
analytics events require valid place IDs before mobile submission and at the
API/database boundaries. Onboarding, location, route-open, filter, and
discovery-status events cannot pollute place-linked analytics or trending
inputs or store live-location history.
Personalization SQL now length-checks `duration_seconds` metadata before
casting it for time-spent affinity scoring and length-checks/range-checks
`rating` metadata before converting 4-5 star ratings into positive category
affinity and 1-2 star ratings into negative category affinity, protecting
against malformed direct analytics writes and clock-skewed client durations.
Place-linked analytics events, implicit personalization affinities, and
computed trending scores now count only approved places that are not
permanently closed. Trending scores now count only high-intent positive events
(`save`, `directions_tap`, `open_details`, `share`, and `rating_submitted`
values from 4 to 5), and the trending job clears existing scores for places
that no longer have recent high-intent public activity.

Language codes for preferences, discovery requests, provider search inputs, and
admin provider refreshes now share one normalized language-tag validator. Stored
preferences also have a database format constraint, and the mobile preferences
schema rejects malformed language codes in API responses.
Preference JSON fields now have database shape and length constraints:
`interests`, `avoided_categories`, and `food_restrictions` must remain JSON
arrays within the API-supported maximum lengths, and `accessibility_needs` must
remain a JSON object. Stored preference JSON fields also have serialized-size
constraints to limit direct persistence writes.
Backend preference response validation now applies the same normalization and
bounds as preference updates before persisted preference values reach clients.
Mobile preference response and update schemas now mirror that boundary by
trimming and deduplicating free-form arrays, normalizing language tags,
normalizing accessibility notes, rejecting duplicate accessibility keys after
trimming, and parsing the outbound update payload before sending it. The mobile
preferences form caps free-form food, avoid, and accessibility note inputs using
the same schema-owned bounds before submission, and it trims, item-bounds,
deduplicates, and count-bounds comma-list food and avoid draft values and caps
accessibility note draft values before storing form state. Preference onboarding and the
preferences screen also use the schema-owned full travel-style interest list, so
the UI exposes every interest accepted at the API boundary. Successful
preference updates clear persisted discovery caches before invalidating
discovery queries, preventing recoverable local fallbacks from restoring
results ranked against pre-update preferences.
Discovery ranking uses stored travel pace as a soft visit-duration boost and
explanation signal, while stored food restrictions remain conservative boosts
and explanation signals only when place metadata explicitly includes supported
dietary labels such as vegan, vegetarian, gluten-free, kosher, or halal; unknown
places are not filtered out or inferred from loose text.

Backend preference and saved-place write services now own their persistence
commits, keeping routers focused on authentication, request validation, and
fail-closed write-limit checks.

Frontend lint policy now rejects explicit `any` in mobile/admin TypeScript and
default exports in admin TypeScript modules. Mobile default-export enforcement
remains enabled with exceptions only for Expo Router route files and third-party
declaration shims. Source scans currently find no explicit `any` in
`mobile/src` or `admin/src`, and no default exports in `admin/src`.

Use the AST parse command above for local dependency-free backend syntax checks.
The direct interpreter can also run `compileall`; set `PYTHONPYCACHEPREFIX`
outside the source tree or use a verified temporary cache path that is deleted
afterward because the source-artifact guard correctly rejects bytecode in the
working tree.

## Blocked In This Environment

- `python.exe` and `python3.exe` PowerShell shims fail in this shell.
- Docker engine-backed commands such as `docker image ls`,
  `docker compose build`, and `docker compose up --build` fail in this shell
  with Docker API pipe permission denial, so containerized dependency
  resolution and runtime smoke checks cannot be performed here.
- `npm install --package-lock-only --ignore-scripts --audit=false --fund=false`
  is blocked through the PowerShell `npm.ps1` wrapper by local execution policy.
  Retrying through `npm.cmd` reached the npm resolver but failed with registry
  `EACCES` socket restrictions on scoped package metadata such as
  `@sentry/react`, so frontend lockfiles and dependencies cannot be generated in
  this workspace. Retrying `npm.cmd install --package-lock-only
  --ignore-scripts --no-audit --no-fund --offline` also fails with
  `ENOTCACHED` for uncached package metadata, confirming the local npm cache is
  insufficient to resolve committed frontend lockfiles without registry access.
- `node scripts/validate-frontend-lockfiles.mjs` currently fails because
  neither `mobile/package-lock.json` nor `admin/package-lock.json` is committed.
  Frontend CI now runs this hardened validator before each app's `npm ci`, and
  the admin Docker build runs the same validator before image construction.
- `node scripts/run-release-gates.mjs` currently fails at
  `node scripts/validate-backend-lockfiles.mjs`, as expected while backend
  lockfiles are absent. `node scripts/run-release-gates.mjs --skip-lockfiles`
  is available only for local non-blocked verification and does not satisfy
  production release readiness.
- `cd mobile; npm.cmd run lint` and `cd admin; npm.cmd run lint` fail because
  `eslint` is unavailable in `node_modules`.
- Admin and mobile ESLint config syntax checks pass with `node --check`, but
  full lint enforcement still requires frontend dependency installation.
- `cd mobile; npm.cmd run format:check` and `cd admin; npm.cmd run format:check`
  fail because `prettier` is unavailable in `node_modules`.
- `npm.cmd run typecheck` cannot run for either frontend app until frontend
  dependencies are installed; `tsc` is currently unavailable in `node_modules`.
- `cd admin; npm.cmd run typecheck` fails with `tsc` unavailable.
- `cd mobile; npm.cmd run typecheck` fails with `tsc` unavailable.
- `cd mobile; npm.cmd test -- client.test.ts clientRefresh.test.ts` also
  cannot run until frontend dependencies are installed; `jest` is currently
  unavailable in `node_modules`.
- `cd mobile; npm.cmd test -- auth.api.test.ts authCache.test.ts
  placeCachePolicy.test.ts savedCache.test.ts discoveryCache.test.ts
  discovery.schemas.test.ts
  privacy.test.ts` cannot run until frontend dependencies are installed;
  `jest` is currently unavailable in `node_modules`.
- `cd mobile; npm.cmd test -- places.schemas.test.ts discoveryCache.test.ts
  discovery.schemas.test.ts privacy.test.ts auth.api.test.ts
  placeCachePolicy.test.ts` cannot run until frontend dependencies are
  installed; `jest` is currently unavailable in `node_modules`.
- `cd admin; npm.cmd test -- client.test.ts` cannot run until frontend
  dependencies are installed; `vitest` is currently unavailable in
  `node_modules`.
- `cd admin; npm.cmd test -- client.test.ts schemas.test.ts` cannot run until
  frontend dependencies are installed; `vitest` is currently unavailable in
  `node_modules`.
- `node scripts/validate-backend-lockfiles.mjs` currently fails because
  `backend/requirements.lock` and `backend/requirements-dev.lock` are not
  committed.
- `pip.exe lock -o requirements.lock .` was attempted with short timeouts but
  failed while resolving build dependencies from PyPI with `WinError 10013`
  socket restrictions, so backend lockfiles cannot be generated in this
  workspace.
- `pip install -c requirements-dev.lock -e ".[dev]"` is blocked until backend
  lockfiles are generated and network access can fetch the locked artifacts.
- `cd backend; python -m ruff check .` and `cd backend; python -m mypy app`
  fail because `ruff` and `mypy` are not installed.
- `cd backend; python -m pytest` fails because `pytest` is not installed.
- `node scripts/validate-mobile-release-config.mjs` currently passes with
  `mobile_release_config_ok`. A real Expo/EAS project must still be
  provisioned and matched to the committed project UUID before production
  release.
- `node scripts/validate-env-contract.mjs` currently passes with
  `env_contract_ok`.
- `node scripts/validate-secret-hygiene.mjs` currently passes with
  `secret_hygiene_ok`.
- `node scripts/validate-runtime-manifests.mjs` currently passes with
  `runtime_manifests_ok`.
- `node scripts/validate-backend-readiness.mjs` currently passes with
  `backend_readiness_ok`.
- `node scripts/validate-backend-worker-scheduler.mjs` currently passes with
  `backend_worker_scheduler_ok`.
- `node scripts/validate-compose-runtime.mjs` currently passes with
  `compose_runtime_ok`.
- `node scripts/validate-backend-migration-schema.mjs` currently passes with
  `backend_migration_schema_ok`.
- `node scripts/validate-api-contract.mjs` currently passes with
  `api_contract_ok`.
- `node scripts/validate-discovery-ranking-contract.mjs` currently passes with
  `discovery_ranking_contract_ok`.
- `node scripts/validate-itinerary-contract.mjs` currently passes with
  `itinerary_contract_ok`.
- `node scripts/validate-mobile-ui-formatters.mjs` currently passes with
  `mobile_ui_formatters_ok`.
- `node scripts/validate-admin-ui-schemas.mjs` currently passes with
  `admin_ui_schemas_ok`.
- `node scripts/validate-backend-authz-contract.mjs` currently passes with
  `backend_authz_contract_ok`.
- `node scripts/validate-backend-rate-limit-contract.mjs` currently passes with
  `backend_rate_limit_contract_ok`.
- `node scripts/validate-backend-request-limits.mjs` currently passes with
  `backend_request_limits_ok`.
- `node scripts/validate-backend-route-responses.mjs` currently passes with
  `backend_route_responses_ok`.
- `node scripts/validate-backend-schema-contract.mjs` currently passes with
  `backend_schema_contract_ok`.
- `node scripts/validate-zod-strict-schemas.mjs` currently passes with
  `zod_strict_schemas_ok`.
- `node scripts/validate-backend-security-headers.mjs` currently passes with
  `backend_security_headers_ok`.
- `node scripts/validate-backend-release-config.mjs` currently passes with
  `backend_release_config_ok`.
- `node scripts/validate-observability-contract.mjs` currently passes with
  `observability_contract_ok`.
- `node scripts/validate-analytics-contract.mjs` currently passes with
  `analytics_contract_ok`.
- `node scripts/validate-privacy-contract.mjs` currently passes with
  `privacy_contract_ok`.
- `node scripts/validate-preferences-contract.mjs` currently passes with
  `preferences_contract_ok`.
- `node scripts/validate-ai-contract.mjs` currently passes with
  `ai_contract_ok`.
- `node scripts/validate-provider-contract.mjs` currently passes with
  `provider_contract_ok`.
- `node scripts/validate-place-report-contract.mjs` currently passes with
  `place_report_contract_ok`.
- `node scripts/validate-architecture-docs.mjs` currently passes with
  `architecture_docs_ok`.
- `node scripts/validate-privacy-security-docs.mjs` currently passes with
  `privacy_security_docs_ok`.
- `node scripts/validate-verification-docs.mjs` currently passes with
  `verification_docs_ok`.
- `node scripts/validate-production-readiness-audit.mjs` currently passes with
  `production_readiness_audit_ok`.
- `node scripts/validate-ci-workflow.mjs` currently passes with
  `ci_workflow_ok`.
- `node scripts/validate-release-gate-coverage.mjs` currently passes with
  `release_gate_coverage_ok`.
- `node scripts/validate-admin-nginx-config.mjs` currently passes with
  `admin_nginx_config_ok`.
- `node scripts/validate-docker-contexts.mjs` currently passes with
  `docker_contexts_ok`.
- `node scripts/validate-dockerfiles.mjs` currently passes with
  `dockerfiles_ok`.
- `node scripts/validate-compose-security.mjs` currently passes with
  `compose_security_ok`.
- Targeted backend tests for saved collection canonicalization, approved-place
  filtering before saved-list limits, and joined saved-list record formatting
  were added but cannot run in this workspace because `pytest` is not
  installed.
- Targeted mobile saved-place schema tests now cover non-canonical collection
  names, oversized saved-list responses, and timestamped saved-place cache
  envelopes but cannot run in this workspace because `jest` is unavailable in
  `node_modules`.
- Targeted mobile saved collection helper/API tests now cover custom collection
  slug normalization before save/unsave requests, and the place-detail custom
  collection input is capped at the same collection-name length, but these
  tests cannot run in this workspace because `jest` is unavailable in
  `node_modules`.
- Targeted mobile route-planning tests now cover invalid coordinate filtering
  before directions URL generation, route-limit warnings based only on valid
  stops, and route-level directions analytics through
  `route_directions_opened`, but cannot run in this workspace because `jest` is
  unavailable in `node_modules`.
- Targeted mobile Maps/native URL/share helper tests now cover coordinate
  validation, URL-encoded origins, waypoints, destinations, stable coordinate
  rounding, capped multi-stop URL construction, URL intent validation,
  credentialed/private-host rejection, native capability checks, native open
  failures, native share message normalization, dismissed/completed share
  outcomes, and fail-soft native share failures, but cannot run in this
  workspace because `jest` is unavailable in `node_modules`.
- Targeted backend tests for production API/CORS URL validation were added but
  cannot run in this workspace because `pytest` is not installed.
- Targeted backend tests for production database URL and TLS validation were
  added but cannot run in this workspace because `pytest` is not installed.
- Targeted backend tests for production Sentry and OTLP endpoint validation were
  added but cannot run in this workspace because `pytest` is not installed.
- Targeted backend tests for production JWT and provider-key secret validation
  were added but cannot run in this workspace because `pytest` is not installed.
- Targeted backend tests for AI smoke CLI provider-fact override parsing were
  added but cannot run in this workspace because `pytest` is not installed.
- Targeted backend tests for runtime identifier configuration validation were
  added but cannot run in this workspace because `pytest` is not installed.
- Targeted mobile/admin tests for Sentry DSN validation were added but cannot
  run in this workspace because `jest` and `vitest` are unavailable in
  `node_modules`.
- Targeted backend tests for provider/place identity, country-code validation,
  provider website URL including credential rejection, and provider JSON shape
  constraints were added but
  cannot run in this workspace because `pytest` is not installed.
- Targeted backend tests for provider photo resource-name validation, media URL
  construction, media type validation, and proxy byte-limit checks were added
  but cannot run in this workspace because `pytest` is not installed.
- Targeted backend tests for provider category, photo-count, attribution text,
  and attribution URI bounds were added but cannot run in this workspace
  because `pytest` is not installed.
- Targeted backend tests for provider search included-type bounds were added but
  cannot run in this workspace because `pytest` is not installed.
- Targeted backend tests for provider category/photo array length database
  constraints were added but cannot run in this workspace because `pytest` is
  not installed.
- Targeted backend tests for provider and enrichment JSON serialized-size
  persistence constraints were added but cannot run in this workspace because
  `pytest` is not installed.
- Targeted backend/mobile/admin tests for category, photo, attribution text/URI,
  and nearby-related-place response bounds were added but cannot run in this
  workspace because `pytest`, `jest`, and `vitest` are unavailable.
- Targeted backend/mobile/admin tests for place name, address, and summary
  photo-attribution text/URI response bounds were added but cannot run in this
  workspace because `pytest`, `jest`, and `vitest` are unavailable.
- Targeted backend/mobile/admin tests for place-detail enrichment array bounds
  were added but cannot run in this workspace because `pytest`, `jest`, and
  `vitest` are unavailable.
- Targeted backend/mobile/admin tests for optional enrichment text bounds were
  added but cannot run in this workspace because `pytest`, `jest`, and `vitest`
  are unavailable.
- Targeted backend/mobile/admin tests for provider price-level and
  business-status bounds were added but cannot run in this workspace because
  `pytest`, `jest`, and `vitest` are unavailable.
- Targeted backend tests for place-enrichment text and AI-model persistence
  constraints were added but cannot run in this workspace because `pytest` is
  not installed.
- Targeted backend tests for Google Place Details URL encoding, malformed
  nearby search result parsing, and incomplete search result normalization were
  added but cannot run in this workspace because `pytest` is not installed.
- Targeted backend tests for sanitized opening hours, bounded provider payload
  snapshots, provider JSON content-type handling, and provider JSON size
  constraints were added but cannot run in this workspace because `pytest` is
  not installed.
- Targeted mobile/admin place schema tests now cover opening-hours
  normalization but cannot run in this workspace because `jest` and `vitest`
  are unavailable.
- Targeted backend tests for provider refresh job batch bounds, malformed limit
  fallback, language-code fallback, malformed queued place-id rejection, and
  background/service refresh cleanup failures after paid details calls were
  added but cannot run in this workspace because `pytest` is not installed.
- Targeted backend tests for provider metrics Redis-label normalization,
  counter parsing, daily call-budget reservation, and repaired budget-count
  telemetry reads were added but cannot run in this workspace because `pytest`
  is not installed.
- Targeted backend tests for admin audit-log persistence constraints were added
  but cannot run in this workspace because `pytest` is not installed.
- Targeted backend tests for admin audit request-context normalization were
  added but cannot run in this workspace because `pytest` is not installed.
- Targeted backend/admin tests for admin audit response labels, request context,
  and bounded metadata were added but cannot run in this workspace because
  `pytest` and `vitest` are unavailable.
- Targeted backend/admin tests for admin quality response text, category,
  provider identity, Google Places budget fields, and bounded admin list
  responses were added but cannot run in this workspace because `pytest` and
  `vitest` are unavailable.
- Targeted backend tests for admin place-list filter normalization and joined
  admin place-list record queries were added but cannot run in this workspace
  because `pytest` is not installed.
- Targeted backend tests for admin city-filter wildcard escaping were added but
  cannot run in this workspace because `pytest` is not installed.
- Targeted backend/admin tests for editorial-tag response and persistence
  bounds were added but cannot run in this workspace because `pytest` and
  `vitest` are unavailable.
- Targeted admin tests for enrichment and metadata request normalization were
  added but cannot run in this workspace because `vitest` is unavailable in
  `node_modules`.
- Targeted admin formatter tests now cover UTC date/date-time output,
  malformed or oversized timestamp values, bounded text snippets, bounded
  grouped integer/decimal output, bounded audit metadata display, and
  unserializable metadata fallback, but cannot run in this workspace because
  `vitest` is unavailable in `node_modules`.
- Targeted admin frontend tests for place-list filter query normalization and
  oversized filter rejection were added but cannot run in this workspace because
  `vitest` is unavailable in `node_modules`.
- Targeted backend tests for place report description and status/resolution
  persistence constraints were added but cannot run in this workspace because
  `pytest` is not installed.
- Targeted mobile report API tests now cover report-description trimming, blank
  omission, and oversize rejection before request submission but cannot run in
  this workspace because `jest` is unavailable in `node_modules`.
- Targeted backend/admin tests for report response text bounds were added but
  cannot run in this workspace because `pytest` and `vitest` are unavailable.
- Targeted backend tests for JWT payload validation, refresh-token request
  bounds, refresh token hash format, token lifetime settings, and lifecycle
  persistence constraints were added but cannot run in this workspace because
  `pytest` is not installed.
- Targeted backend service tests for guest-upgrade locking, duplicate-email
  registration races, login/refresh token-issuance locks, and saved,
  preference, analytics, report, and admin user-scoped write locks were added,
  but cannot run in this workspace because the generic `python.exe` launcher
  fails to start with `A specified logon session does not exist`, while the
  direct Python interpreter reaches Python and fails with `No module named
  pytest`.
- Targeted mobile/admin auth schema and API client tests for token response
  bounds, cached-token reuse guards, concurrent refresh coalescing, timestamped
  mobile cached-user fallback, and initial admin-shell token validation were
  added but cannot run in this workspace because `jest` and `vitest` are
  unavailable in `node_modules`.
- Targeted backend tests for rate-limit client identifier normalization were
  added but cannot run in this workspace because `pytest` is not installed.
- Targeted backend/mobile/admin tests for bounded public API error envelopes,
  frontend JSON request/response body guards including declared response-length
  preflight, and backend request-body limit helpers were added but cannot run in
  this workspace because `pytest`, `jest`, and `vitest` are unavailable.
- Targeted mobile/admin tests for UUID path-segment validation on dynamic
  place/report routes, global-only analytics place-id omission, and place-linked
  analytics place-id rejection were added but cannot run in this workspace
  because `jest` and `vitest` are unavailable in `node_modules`.
- Targeted backend tests for unsafe rate-limit Redis prefix configuration were
  added but cannot run in this workspace because `pytest` is not installed.
- Targeted backend tests for fail-closed sensitive route rate limiting,
  including refresh/logout token limiter key behavior on Redis failures, were
  added but cannot run in this workspace because `pytest` is not installed.
- Targeted backend tests for nearby-discovery rate-limit actor precedence,
  hashed limiter keys, and provider cleanup failures after paid search were
  added but cannot run in this workspace because `pytest` is not installed.
- Targeted backend tests for hashed per-user saved/preference/account-deletion
  write limiter keys, route-level account-deletion limiter enforcement,
  admin/provider write-limit action coverage, limit rejection, and
  Redis-unavailable fail-closed behavior were added but cannot run in this
  workspace because `pytest` is not installed.
- Targeted backend tests for photo proxy rate-limit keys, limit rejection,
  Google-owned redirect target validation,
  rate-limit-before-lookup ordering, and Redis-unavailable fail-closed behavior
  were added but cannot run in this workspace because `pytest` is not installed.
- Targeted backend tests for readiness Redis ping validation and Alembic
  revision-set checks were added but cannot run in this workspace because
  `pytest` is not installed.
- Targeted backend tests for AI enrichment list bounds, provider JSON
  content-type handling, provider response/output text size caps, and persisted
  enrichment JSON/source-field constraints were added but cannot run in this
  workspace because `pytest` is not installed.
- Targeted backend tests for AI missing-place enrichment batch bounds were added
  but cannot run in this workspace because `pytest` is not installed.
- Targeted backend tests for AI prompt-input normalization, provider-fact
  allowlisting, and context-size bounds were added but cannot run in this
  workspace because `pytest` is not installed.
- Targeted backend tests for anonymous session identifier validation were added
  but cannot run in this workspace because `pytest` is not installed.
- Targeted backend tests for analytics event coordinate rounding, metadata
  validation, metadata persistence constraints, and approved-only public place
  event acceptance were added but cannot run in this workspace because `pytest`
  is not installed.
- Targeted backend tests for fail-closed extra-field rejection across auth,
  discovery, analytics, saved/report/preference/admin request bodies,
  provider contracts, and AI prompt/output schemas were added but cannot run in
  this workspace because `pytest` and backend dependencies are unavailable.
- Targeted mobile/admin tests for fail-closed frontend request schemas across
  auth, saved-place, report, discovery, preferences, and admin mutations were
  added but cannot run in this workspace because `jest` and `vitest` are
  unavailable in `node_modules`.
- Targeted backend/admin tests for non-finite numeric rejection across
  discovery, analytics, provider/place, admin, AI prompt-input, repository
  conversion, place/enrichment/event/trending persistence constraints, and
  admin trending response parsing were added but cannot run in this workspace
  because `pytest` and `vitest` are unavailable.
- Targeted mobile/admin schema tests now cover non-finite discovery,
  place-detail, admin score mutation, and trending score response values, but
  cannot run in this workspace because `jest` and `vitest` are unavailable.
- Targeted backend tests for bounded personalization duration/rating metadata
  casting, rating feedback weighting, and approved-only affinity inputs were
  added but cannot run in this workspace because `pytest` is not installed.
- Targeted backend tests for approved-only trending score computation and stale
  non-public score clearing were added but cannot run in this workspace because
  `pytest` is not installed.
- Targeted mobile analytics session tests now cover invalid legacy anonymous
  session ids plus shared local-storage helper usage and UUID-generation failure
  paths, but cannot run in this workspace because `jest` is unavailable in
  `node_modules`.
- Targeted mobile analytics payload tests now cover place-linked coordinate
  rounding, invalid-coordinate dropping, metadata normalization, oversized
  metadata truncation, global-only place-id and coordinate dropping, invalid
  place-linked event suppression, and normalized event request bodies but cannot
  run in this workspace because `jest` is unavailable in `node_modules`.
- Targeted mobile location fallback tests now cover manual query bounds,
  invalid geocoder coordinates, and current-location grant/denied/unavailable
  outcomes but cannot run in this workspace because `jest` is unavailable in
  `node_modules`.
- Targeted backend/mobile/admin tests for user identity display-name, email,
  auth-state, Argon2 password-hash persistence, and avatar URL validation
  including credential rejection were added but cannot run in this workspace
  because `pytest`, `jest`, and `vitest` are unavailable.
- Targeted backend tests for language-code validation and preference persistence
  constraints were added but cannot run in this workspace because `pytest` is
  not installed.
- Targeted backend tests for preference JSON shape and length constraints were
  added but cannot run in this workspace because `pytest` is not installed.
- Targeted backend tests for preference JSON serialized-size persistence
  constraints were added but cannot run in this workspace because `pytest` is
  not installed.
- Targeted backend tests for preference response normalization and bounds were
  added but cannot run in this workspace because `pytest` is not installed.
- Targeted mobile preference schema/API tests now cover malformed language
  codes, free-form preference normalization, duplicate accessibility-key
  rejection, and normalized PUT payloads but cannot run in this workspace
  because `jest` is unavailable in `node_modules`.
- Targeted mobile/admin place schema tests now cover unsafe URL schemes for
  place photos, provider websites, whitespace-contaminated URLs, embedded
  credentials, and
  timestamped place-detail cache envelopes but cannot run in this workspace
  because `jest` and `vitest` are unavailable in `node_modules`.
- Targeted mobile tests for timestamped auth-user/place-detail/saved-place/
  discovery cache freshness, local-cache JSON size guards, safe local-storage
  helper usage, stale auth-bootstrap invalidation, and privacy cleanup were
  added but cannot run in this workspace because `jest` is unavailable in
  `node_modules`.
- Targeted backend/mobile/admin tests for provider phone-number validation were
  added but cannot run in this workspace because `pytest`, `jest`, and `vitest`
  are unavailable.
- Targeted backend/mobile discovery API/key tests now cover request coordinate,
  limit, language-code, and filter normalization plus coordinate rounding and
  canonical filter signatures, but cannot run in this workspace because
  `pytest` and `jest` are unavailable.
- Targeted backend/mobile tests for discovery category canonicalization and raw
  category array bounds were added but cannot run in this workspace because
  `pytest` and `jest` are unavailable.
- Targeted backend/mobile tests for bounded discovery result responses were
  added but cannot run in this workspace because `pytest` and `jest` are
  unavailable.
- Targeted backend tests for discovery Redis cache byte decoding, empty/invalid
  cache-value handling, corrupt cache deletion, and oversized cache-payload
  rejection were added but cannot run in this workspace because `pytest` is not
  installed.
- Targeted mobile/admin API client and session tests now cover malformed API
  base URLs, fail-soft admin token storage object/read/write/remove failures,
  and fail-soft mobile SecureStore token read/write/delete failures plus
  auth-expired listener isolation, fail-soft admin auth-expired event
  dispatch/subscription, immediate local admin logout cleanup, fail-soft admin
  logout reloads, and fail-soft mobile
  network subscriptions, but cannot run in this workspace because `jest` and
  `vitest` are unavailable in `node_modules`.
- Full `pytest`, `ruff`, `mypy`, backend imports, `npm run typecheck`,
  `npm test`, and app dev servers require dependency installation. Current
  direct backend imports fail before execution because packages such as
  `sentry_sdk`, `PyJWT`, and `pydantic` are not installed in this shell.

## Required Before Production Release

- Generate and commit backend `requirements.lock` / `requirements-dev.lock` and
  frontend `package-lock.json` files once registry access is available.
- Bind the mobile app to the real EAS project with `npx eas init` and
  `npx eas update:configure`; verify committed config contains a real
  canonical `expo.updates.url`, `expo.extra.eas.projectId`, and the existing
  `runtimeVersion` policy plus non-placeholder `expo.ios.bundleIdentifier` and
  `expo.android.package` values.
- Run backend migrations against a real PostGIS database.
- Run the complete CI pipeline.
- Run a preview mobile build and smoke test a preview-channel EAS Update before
  promoting to production.
- Smoke test mobile discovery with real Google Places and a launch-city
  location, including `node scripts/smoke-production-release.mjs` against the
  deployed API.
- Smoke test AI enrichment with real OpenAI credentials and admin review,
  including `places-admin smoke-ai --confirm-paid-call`.
- Configure Sentry, OpenTelemetry, backups, provider quotas, budget alerts, and
  optional `GOOGLE_PLACES_DAILY_CALL_LIMIT` values in staging and production.
