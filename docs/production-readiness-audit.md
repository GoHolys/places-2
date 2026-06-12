# Production Readiness Audit

Date: 2026-06-09
Updated: 2026-06-11

## Objective

Build the `plan.md` tourist discovery product as production-oriented application code:
real accounts, real location flow, real provider-backed places, PostgreSQL/PostGIS
persistence, deterministic ranking, AI enrichment bounded by retrieved facts,
saved places, preferences, analytics, moderation/admin tooling, observability,
rate limiting, CI/CD gates, and deployment documentation.

## Evidence Checklist

| Requirement | Evidence | Current Status |
| --- | --- | --- |
| FastAPI backend with feature modules | `backend/app/main.py`, `backend/app/modules/*` | Implemented |
| PostgreSQL/PostGIS persistence | `backend/app/models.py`, `backend/migrations/versions/0001_initial.py`, `docker-compose.yml` | Implemented; real database smoke test still required |
| Real provider integration, no production fake provider | `backend/app/modules/places/google_places.py`, `backend/app/modules/places/normalizer.py`, `backend/app/modules/places/places_schemas.py`, `scripts/smoke-production-release.mjs` | Implemented with provider/place identity, category/photo metadata bounds, Google Places search/detail redirect rejection, JSON content-type enforcement, fail-closed malformed nearby search result parsing, streamed 1 MiB Google Places search/detail JSON response caps, control/whitespace-normalized opening hours, bounded provider payload snapshots, country-code, public-host website URL validation plus matching DB constraints; launch-city smoke also disables automatic redirects, requires JSON content types, caps API JSON responses before parsing, stream-caps optional photo reads, bounds place-detail photo metadata, enforces the place-detail data freshness window, rejects stale discovery fallbacks, enforces `is_open_now=true` when `SMOKE_OPEN_NOW=true`, and rejects missing categories, out-of-radius distances, duplicate place IDs, missing scores, and missing recommendation reasons; requires real `GOOGLE_PLACES_API_KEY` smoke test |
| Provider abstraction | `SearchNearbyPlacesInput`, `ExternalPlaceResult`, `DiscoveryService` provider factory | Implemented for Google-first architecture; V1 smart category filters expand to guarded conservative Google included types |
| Deterministic explainable ranking | `backend/app/modules/discovery/discovery_ranking.py`, `discovery_explanations.py`, `backend/tests/test_ranking.py`, `scripts/validate-discovery-ranking-contract.mjs` | Implemented; deterministic scoring weights, hard filters, temporary-closure downgrades and open-now exclusion, closing-soon/opening-later hour proximity scoring, low-rated non-landmark filtering and few-review quality downgrades with landmark/hidden-gem exceptions, provider-confidence and admin-reviewed enrichment quality boosts, bounded open-report quality penalties backed by repository report counts, generic uncurated-place tourist relevance downgrades, category diversity, explanation phrases, travel-pace visit-duration boosts, conservative food-restriction metadata boosts without filtering unknown places, cache/provider refresh flow, walkable radius caps, tourist attribute filters, and schema bounds are dependency-free guarded; full pytest still requires dependency installation |
| Discovery endpoint and caching | `POST /discovery/nearby`, Redis cache and stale-provider refresh in `discovery_service.py` | Implemented; nearby discovery is rate-limited before cache/provider work, Redis cache reads tolerate decoded strings and UTF-8 byte payloads while deleting present empty, oversized, non-text, or invalid UTF-8 cache values, backend Redis cache payloads are capped at 1 MB before JSON parse or write, validated stale cache payloads are deleted before recomputing discovery, provider-backed discovery writes commit inside `DiscoveryService` before refreshed responses are cached or AI enrichment is queued, provider client cleanup failures are typed-log fail-soft so already-returned paid search results can still be persisted, provider-failure database fallbacks are returned as stale but not cached as fresh Redis responses, backend discovery cache keys avoid user-derived identifiers while retaining audience, preference, implicit-affinity, and mutable report-state tokens, and mobile query/cache keys include effective radius plus a normalized preference signature so distance-filter, report-state, or preference changes cannot reuse stale nearby results |
| Auth, guest mode, refresh rotation | `backend/app/modules/auth/*`, `backend/app/core/security.py`, `backend/app/models.py` | Implemented; JWT payload claims, bounded bearer access-token header normalization before JWT parsing, refresh-token request bodies, refresh token hashes, lifecycle timestamps, active refresh-token row locks during rotation, login/refresh/account-deletion user row locks, guest account-upgrade row locks, duplicate-email uniqueness-race handling, refresh/logout route-level rate limits, and auth service-owned token persistence commits are constrained |
| User identity validation | `backend/app/modules/auth/auth_schemas.py`, `backend/app/cli.py`, `backend/app/modules/auth/repository.py`, `backend/app/models.py`, `mobile/src/modules/auth/auth.schemas.ts`, `admin/src/api/schemas.ts` | Implemented; emails, display names, Argon2 password hashes, auth-state, and public-host credential-free avatar URLs are normalized or validated at API/write boundaries and DB-constrained, with mobile account input state and admin login email/password state capped by shared auth limits, admin login credential state cleared after session transitions or failed password submissions, admin login refresh-token revocation on token-storage failure, and mobile/admin response schemas also bounding emails before session caching |
| Account deletion/privacy controls | `backend/app/modules/users/*`, `mobile/src/modules/auth/privacy.ts`, `docs/privacy-security.md`, `scripts/validate-privacy-contract.mjs` | Implemented; deletion goes through a users service/repository boundary, removes saved data, preferences, server-side refresh tokens, and local session caches, clears PII, resets elevated roles, anonymizes analytics/report/audit references, rejects deleted users at auth boundaries, row-locks active users across deletion and user-scoped writes so in-flight writes cannot recreate user-linked data after deletion, and the account-deletion endpoint is protected by a fail-closed per-user write limit; dependency-free privacy drift checks are guarded |
| Saved places and collections | `backend/app/modules/saved/*`, `mobile/src/modules/saved/*`, `scripts/validate-itinerary-contract.mjs` | Implemented for Want to visit, Favorites, Today, custom collections, collection-specific unsave, bounded saved-list responses, fail-closed per-user save/unsave write limits before service-owned save/unsave commits, server-side collection slug canonicalization with a DB constraint, mobile save/unsave and response validation for collection slugs, successful mobile save/unsave eviction of the user-scoped persisted saved-list cache before query invalidation, line-bounded saved collection row/tab labels, bounded accessible saved route and collection filter labels, public-place filtering that excludes permanently closed places, and route planning with duplicate-stop removal, invalid-coordinate filtering, clear invalid-route feedback, centralized safe Maps URL generation, capped nearest-stop ordering, bounded walking/transit estimates and display labels, closed-place warnings, route-level directions analytics through `route_directions_opened`, and dependency-free itinerary drift checks |
| Preferences/personalization signals | `backend/app/modules/preferences/*`, `personalization_repository.py`, mobile preferences screens, avoided-category ranking enforcement, accessibility-aware ranking, language-aware discovery, travel-pace and food-restriction ranking explanations, skip/rating feedback signals | Implemented; language codes and preference JSON shapes are API-normalized/validated and DB-constrained, preference updates are per-user rate-limited before service-owned writes, the mobile API boundary normalizes preference payloads before submission, successful mobile preference updates clear persisted discovery caches and invalidate discovery queries, mobile onboarding/preferences use the schema-owned full travel-style interest list with line-bounded chip labels, mobile preference free-form text inputs use schema-owned caps, accessible labels and hints, accessibility note draft caps, and comma-list draft normalization, discovery uses travel pace as a soft visit-duration ranking signal, discovery uses food restrictions only against explicit place metadata, and implicit category affinities use bounded positive/negative rating feedback |
| Analytics and trending | `backend/app/modules/analytics/*`, `backend/app/jobs/compute_trending.py`, `scripts/validate-analytics-contract.mjs` | Implemented; anonymous session identifiers, event coordinates, and metadata shape are API-validated and DB-constrained, preference-onboarding completion/dismissal events, stale-status discovery success metadata, route-open analytics, place rating feedback, and bounded mobile place-detail time-spent metadata are recorded, mobile drops place IDs and coordinates from global-only events and suppresses invalid place-linked events before submission, global-only events reject place IDs and coordinates while place-linked events require place IDs at API and DB boundaries, analytics event writes are committed inside the analytics service after public-place checks, authenticated admin traffic is dropped before persistence, recent duplicate ranking-influencing events from the same actor/place/event are suppressed before persistence with compound duplicate lookup indexes, place-linked events/trending inputs are limited to approved places that are not permanently closed, trending scores count only high-intent positive events and 4-5 rating feedback, event/trending numeric persistence rejects `NaN` values, retention cleanup deletes old events in bounded logged batches backed by a leading `created_at` index, and dependency-free analytics privacy/retention drift checks are guarded |
| Report inaccurate info flow | `backend/app/modules/places/places_router.py`, `PlacesService.report`, admin reports route, `backend/app/models.py`, `scripts/validate-place-report-contract.mjs` | Implemented; report descriptions and status/resolution state are DB-constrained, mobile report-description input and state are bounded, public report writes commit inside `PlacesService.report` after public-place validation, report creation row-locks the place before threshold counting so concurrent second reports still mark `needs_review`, mobile report submission clears discovery and reported-place detail caches before invalidating queries, first open reports apply a bounded discovery-ranking downgrade, and the second open report marks the place `needs_review` before a bounded Google-backed provider refresh is queued after commit |
| Admin moderation dashboard | `admin/src/routes/*`, `admin/src/components/PlaceModerationPanel.tsx`, `backend/app/modules/admin/*`, `backend/app/models.py`, `scripts/validate-admin-ui-schemas.mjs` | Implemented; provider refresh actions now create audit logs, admin/provider mutations are per-admin rate-limited before writes or provider calls, admin list/report/quality read orchestration and moderation/enrichment/metadata/report-status writes go through `AdminService`, admin pending and filtered place lists load joined `PlaceRecord` rows instead of issuing per-place lookups, audited provider refresh commits through `PlacesService`, manual/admin Google provider close failures are typed-log fail-soft after paid details calls so returned details can still be persisted, audit log structure and request context are DB-constrained, admin auth user response schemas share bounded email/display-name limits, admin login email/password input state is capped by shared auth limits and cleared after session transitions or failed password submissions, admin login revokes newly issued refresh tokens when token storage fails, admin place filters and admin enrichment/metadata mutation payloads are normalized on the frontend and backend, admin place-list city/category filter input state and admin moderation free-form text/list and numeric input strings are bounded before React state and submit parsing, admin place category labels are trimmed/deduplicated/bounded before rendering, admin status/provider/report/audit labels use a bounded shared display-label formatter, admin login errors, report text snippets, moderation-card place names/addresses, quality metric-card labels/values, quality-dashboard place names/cities, and audit IP-address display are bounded and control/whitespace-normalized before display, admin auth/moderation/report/provider-refresh actions expose contextual accessible labels from bounded display strings, admin quality counts and trending scores use bounded shared number formatters, loading, unavailable, or exhausted Google Places daily budget status shows a visible warning and disables admin provider refresh actions, admin audit/freshness timestamps use a bounded shared UTC formatter, audit metadata display is bounded through a shared formatter, admin reads retry only recoverable API failures, and related admin query data refreshes |
| AI enrichment without invented facts | `backend/app/modules/ai_enrichment/*`, `backend/app/jobs/enrich_places.py`, `backend/app/cli.py`, `backend/app/models.py`, `scripts/validate-ai-contract.mjs` | Implemented; structured output validation, bounded enrichment batches for approved non-permanently-closed places, bounded provider-fact prompt input, no-invented-facts prompting, source-field attribution checks, persisted enrichment JSON/source-field constraints, per-place enrichment commits after successful paid AI calls, and a paid-call-confirmed AI smoke command are in place, OpenAI is optional for core discovery uptime, missing-place enrichment dispatch and direct job execution skip when OpenAI is absent, fail-soft AI dispatch failures log a stable exception type, and enabling AI summaries still requires a real `OPENAI_API_KEY` smoke test |
| Mobile discovery UX | `mobile/src/modules/discovery/screens/DiscoveryScreen.tsx`, `mobile/src/modules/location/location.permissions.ts`, map/filter/place-card components, tourist smart filters | Implemented; first-open location explanation, permission grant/deny analytics that keep native location-unavailable failures separate as `location_unavailable`, manual location fallback, bounded manual-location draft state plus bounded and unsafe-query-rejecting geocode queries with explicit input accessibility labels and hints, rounded and invalid-coordinate rejection, sanitized selected-location labels, stale-result notices, bounded category labels, line-bounded discovery filter/onboarding chip labels and location subtitle, plan-named smart filters including Near me, Open now, Free, Walkable, Top rated, Hidden gems, Food, Culture, Views/photos, Nightlife, Family, Rainy day, Romantic, and Short visit, clustered map markers with a visible slug-normalized tourist category legend derived from the same grouping helper as marker colors, shared button and empty-state text bounds, safe distance/rating/review-count/price/visit-duration/display/text formatting including control/whitespace-normalized account identity/auth-provider labels and native map place text, and bounded Near me/1.5 km/2.5 km/5 km/10 km search-radius controls with the backend's 1.5 km walkable cap are dependency-free guarded |
| Place details, directions, sharing, reports | `mobile/src/modules/places/screens/PlaceDetailsScreen.tsx` | Implemented with provider factual sections including opening hours, website, and phone when available; backend response schemas and mobile/admin schemas keep generated API photo proxy URLs credential-free while requiring public-host external website/attribution links and safe phone values, backend provider photo resource names are validated before proxying, mobile distance/rating labels reject invalid numeric display values, mobile category/tag labels are bounded and sanitized before display, mobile detail-header, body section, opening-hours, phone-label, nearby-place, and share text use bounded text snippets, compact place-detail facts/tags/report chips/collection chips/rating chips are line-bounded, custom-collection and report-description text inputs expose bounded accessible labels and hints, mobile price labels strip provider enum prefixes before display, mobile visit-duration labels share schema-aligned bounds and hour/minute formatting, mobile directions links use shared coordinate validation plus URL encoding, and native sharing uses a shared bounded fail-soft helper |
| Offline/poor-network behavior | MMKV caches for discovery, details, saved places; timestamped discovery/place-detail/saved-place/auth-user cache age policies; cached authenticated user restore; recoverable discovery/place-detail/saved-place cache policies; refresh-token failures only clear sessions on `401`/`403`, and concurrent `401` responses share one refresh request | Implemented at app level; cached stale discovery responses are labeled with the same stale-result notice as live stale responses, discovery and saved-place cache fallback are limited to refresh-in-progress or recoverable network/timeout/rate-limit/server failures, saved-place mutations evict the current user's persisted saved-list cache after server success so recoverable fallback cannot resurrect pre-mutation saved data, cache reads/writes/deletes and session cleanup use fail-soft local-storage helpers with raw MMKV access rejected outside the shared helper boundary, local client validation errors do not use stale cache fallbacks, mobile query retries are shared and recoverable-only for network, timeout, rate-limit, and server failures, mobile NetInfo subscriptions use a shared fail-soft helper, disconnected and internet-unreachable states show poor-network recovery UI, mobile user-facing error messages are bounded and control/whitespace-normalized before display, and dependency-free cache-policy drift checks are guarded; frontend tests still require dependency installation |
| Rate limiting, provider budget, and API security headers | `backend/app/core/rate_limits.py`, `backend/app/core/request_limits.py`, `backend/app/core/security_headers.py`, `backend/app/modules/places/google_places.py`, `backend/app/modules/places/provider_metrics.py`, `scripts/validate-backend-rate-limit-contract.mjs`, `scripts/validate-backend-request-limits.mjs`, `scripts/validate-provider-contract.mjs`, `scripts/validate-backend-security-headers.mjs`, route-level auth/discovery/report/event/photo limits, photo proxy content-type validation | Implemented; client key values are IP-validated and bounded, global and route-level limiter keys hash sensitive client/actor/place identifiers before Redis/log exposure, Redis key prefixes are key-safe, write-path request bodies are bounded and dependency-free guarded, route-level rate-limit policy drift is guarded, Google Places field-mask cost controls, streamed provider JSON response caps, provider daily-budget reservation and budget telemetry repair, provider metric labels, provider schema bounds, provider URL encoding, fail-closed queued refresh place-id parsing, typed provider-refresh dispatch failure logging with bounded place IDs, and photo-proxy safety are guarded dependency-free, backend API security-header drift is guarded, backend request/provider/AI contract schemas reject unknown JSON fields, and frontend write-path schemas mirror that fail-closed boundary before fetch |
| Observability hooks | `backend/app/core/config.py`, `backend/app/core/telemetry.py`, `backend/app/core/logging.py`, Sentry init in backend/mobile/admin, `scripts/validate-backend-release-config.mjs`, `scripts/validate-observability-contract.mjs` | Implemented; backend staging/production OTLP URLs reject embedded credentials, backend/frontend Sentry DSNs reject malformed, insecure, or password-bearing values, backend structured warning logs route exception text through bounded redaction before logging, including assignment-style secrets and authorization headers, observability wiring drift is guarded dependency-free, and real Sentry/OTel projects are still required |
| Health and readiness checks | `backend/app/main.py`, `backend/tests/test_readiness.py`, `scripts/validate-backend-readiness.mjs`, Docker healthchecks | Implemented; `/ready` checks Redis ping response, DB connectivity, and exact Alembic revision-head state with bounded probe time, Docker targets `/ready`, and dependency-free readiness drift checks are guarded; live PostGIS/Redis smoke test still required |
| Dockerized local services | `docker-compose.yml`, backend/admin Dockerfiles, backend/admin `.dockerignore`, `admin/nginx.local.conf` | Compose config verified; backend runtime image uses a separate builder stage, locked no-cache pip installs, no Python bytecode writing, no compiler/development packages in the runtime stage, an installed `curl` healthcheck dependency with apt cleanup, and non-root `appuser`; admin Nginx runtime requires lockfile-backed `npm ci`, validates `VITE_API_BASE_URL` as an origin-only URL and public HTTPS outside local/test, including rejection of localhost and private-address hosts, before building static assets, uses non-root `nginx`, and listens on unprivileged container port `8080`; app-owned Compose services use `init: true`, `pids_limit: 256`, read-only root filesystems, `no-new-privileges:true`, `cap_drop: ALL`, and explicit tmpfs writable paths; Docker build contexts exclude env files, dependency folders, caches, logs, and local database artifacts; `docker compose up --build` still not verified |
| CI/CD gates | `.github/workflows/ci.yml`, `.github/workflows/codeql.yml`, `.github/dependabot.yml`, `.github/pull_request_template.md`, `README.md`, `docs/architecture.md`, `docs/privacy-security.md`, `docs/deployment.md`, `docs/verification.md`, `docs/runbooks/production-release.md`, `scripts/validate-ci-workflow.mjs`, `scripts/validate-codeql-workflow.mjs`, `scripts/validate-dependabot-config.mjs`, `scripts/validate-pr-template.mjs`, `scripts/validate-readme.mjs`, `scripts/validate-architecture-docs.mjs`, `scripts/validate-privacy-security-docs.mjs`, `scripts/validate-deployment-docs.mjs`, `scripts/validate-verification-docs.mjs`, `scripts/validate-production-readiness-audit.mjs`, `scripts/validate-release-runbook.mjs`, `scripts/validate-release-gate-coverage.mjs`, `scripts/validate-source-artifacts.mjs`, `scripts/validate-ignore-policy.mjs`, `scripts/validate-runtime-manifests.mjs`, `scripts/validate-backend-readiness.mjs`, `scripts/validate-backend-worker-scheduler.mjs`, `scripts/validate-backend-migration-schema.mjs`, `scripts/validate-api-contract.mjs`, `scripts/validate-discovery-ranking-contract.mjs`, `scripts/validate-itinerary-contract.mjs`, `scripts/validate-mobile-ui-formatters.mjs`, `scripts/validate-admin-ui-schemas.mjs`, `scripts/validate-backend-authz-contract.mjs`, `scripts/validate-backend-rate-limit-contract.mjs`, `scripts/validate-backend-request-limits.mjs`, `scripts/validate-backend-security-headers.mjs`, `scripts/validate-backend-release-config.mjs`, `scripts/validate-observability-contract.mjs`, `scripts/validate-analytics-contract.mjs`, `scripts/validate-privacy-contract.mjs`, `scripts/validate-preferences-contract.mjs`, `scripts/validate-ai-contract.mjs`, `scripts/validate-provider-contract.mjs`, `scripts/validate-place-report-contract.mjs`, `scripts/validate-backend-route-responses.mjs`, `scripts/validate-backend-schema-contract.mjs`, `scripts/validate-zod-strict-schemas.mjs`, `scripts/validate-backend-lockfiles.mjs`, `scripts/validate-frontend-lockfiles.mjs`, `scripts/validate-env-contract.mjs`, `scripts/validate-secret-hygiene.mjs`, `scripts/validate-admin-nginx-config.mjs`, `scripts/validate-docker-contexts.mjs`, `scripts/validate-dockerfiles.mjs`, `scripts/validate-compose-security.mjs`, `scripts/validate-compose-runtime.mjs`, `scripts/validate-mobile-release-config.mjs`, `scripts/smoke-production-release.mjs`, `scripts/validate-static-architecture.mjs` | Implemented; backend/frontend dependency lockfile prerequisites are explicit, backend/mobile/admin jobs run hardened validators before installer commands, Docker build jobs run the same lockfile validators before image construction, CI least-privilege permissions, concurrency cancellation, bounded job timeouts, pinned Python/Node runtime setup including the Docker validator job, runtime package metadata, dependency-free backend readiness, worker/scheduler, and migration schema drift checks, API route/client contract drift checks, discovery ranking/cache contract checks, itinerary route-planning checks, mobile UI formatter checks, admin UI schema/display/text/number/timestamp/metadata checks, backend route authz policy checks, backend route rate-limit and request-body limit checks, backend API security-header checks, backend release-config policy checks, observability wiring checks, analytics privacy/retention checks, account-deletion privacy checks, preference schema boundary checks, AI grounding checks, provider cost/photo safety checks, place-report review-flow checks, backend route response-model checks, strict backend Pydantic and frontend Zod schema boundary checks, source artifact and ignore-policy hygiene including generated dependency/build/cache directories while keeping lockfiles commit-eligible, README/architecture/privacy-security/deployment/verification release-guidance drift checks, release gate coverage across operator-facing docs and CI, production readiness audit coverage, Dependabot dependency-update coverage, CodeQL static analysis coverage, production release runbook coverage, and production-focused pull request checklist coverage are guarded, frontend jobs use `npm ci`, backend CI/Docker installs consume lock constraints, secret hygiene and env contract drift are guarded, Docker context hygiene is guarded, Dockerfile plus Compose security/runtime topology are guarded including read-only app containers, tmpfs writable paths, PostGIS/Redis persistence, migrations, backend readiness, and admin build wiring, production admin CSP/security headers are guarded, mobile EAS release config is guarded, static architecture rules are dependency-free, and the post-deploy smoke script help path is checked; requires committed lockfiles, registry access, dependency installation, real EAS project binding, and a deployed API for live smoke tests |
| Production config validation | `backend/app/core/config.py`, `backend/app/cli.py`, frontend API URL checks, `scripts/validate-backend-release-config.mjs`, `scripts/validate-runtime-manifests.mjs`, `scripts/validate-secret-hygiene.mjs` | Implemented; malformed API URLs, empty or invalid release-environment CORS origins, plaintext Redis, placeholder/weak JWT secrets, bounded JWT issuer/token lifetimes, placeholder/test provider keys, unsafe runtime identifiers, staging/production PostgreSQL URLs without explicit TLS, runtime metadata drift, committed high-confidence secret patterns, populated secret env examples, and backend release-config policy drift are rejected |

## Plan-To-Artifact Completion Checklist

This checklist maps the explicit numbered `plan.md` requirements to concrete
repository artifacts and the evidence still needed before the product can be
called fully production-ready.

| Plan Section | Concrete Deliverable | Artifact Evidence | Completion Status |
| --- | --- | --- | --- |
| 2. Non-negotiable requirements | No production mock data, no fake persistence, real accounts/location/provider/database/analytics/moderation/observability, deterministic ranking, privacy controls | `backend/app/models.py`, `backend/app/modules/*`, `mobile/src/modules/*`, `admin/src/*`, `scripts/validate-static-architecture.mjs`, `scripts/validate-api-contract.mjs`, `scripts/validate-secret-hygiene.mjs` | Code and dependency-free guards implemented; live real-service smoke still required |
| 4. First market wedge | Launch-city quality controls for one or two first cities | `docs/runbooks/production-release.md`, `scripts/smoke-production-release.mjs` | Runbook and smoke gate implemented; real launch-city coordinates/results evidence still required |
| 6. Core user experience | First-open location explanation, guest session, preferences, ranked feed, returning-user refresh | `mobile/src/modules/discovery/screens/DiscoveryScreen.tsx`, `mobile/src/modules/auth/auth.store.ts`, `mobile/src/modules/preferences/*`, `scripts/validate-discovery-ranking-contract.mjs` | Implemented; frontend dependency-backed tests and real device smoke still required |
| 7. Main app sections | Best Near Me, map view, place details, smart filters, saved places, preferences, itinerary lite | `mobile/src/modules/discovery/*`, `mobile/src/modules/places/*`, `mobile/src/modules/saved/*`, `mobile/src/modules/preferences/*`, `scripts/validate-itinerary-contract.mjs`, `scripts/validate-mobile-ui-formatters.mjs` | Implemented with guarded contracts; frontend tests/builds still require dependencies |
| 8. Production V1 must-haves | Account/guest mode, manual search fallback, provider-backed discovery, details, save/unsave, preferences, AI summaries, reports, analytics, admin, auth, DB, observability, rate limiting, privacy | Backend/mobile/admin modules and validators listed in the Evidence Checklist | Implemented at code level; lockfiles, dependency installation, real secrets, EAS binding, and live smoke gates remain |
| 9. Real data sources | Google Places provider, provider abstraction, internal curated layer | `backend/app/modules/places/google_places.py`, `normalizer.py`, `places_repository.py`, `models.py`, `scripts/validate-provider-contract.mjs` | Implemented; real `GOOGLE_PLACES_API_KEY` smoke required |
| 10. AI usage policy | Retrieval-only structured AI enrichment with no invented facts | `backend/app/modules/ai_enrichment/*`, `backend/app/jobs/enrich_places.py`, `backend/app/cli.py`, `scripts/validate-ai-contract.mjs` | Implemented and guarded; real `OPENAI_API_KEY` paid-call smoke required before enabling summaries |
| 11. Recommendation system | Deterministic ranking, hard filters, scoring, personalization, diversity, explanations | `backend/app/modules/discovery/discovery_ranking.py`, `discovery_explanations.py`, `backend/tests/test_ranking.py`, `scripts/validate-discovery-ranking-contract.mjs` | Implemented and dependency-free guarded; full pytest still blocked by missing dependencies |
| 12-13. Personalization and trending | Explicit/implicit preference model, analytics signals, trending scores, abuse limits | `backend/app/modules/preferences/*`, `personalization_repository.py`, `analytics/*`, `backend/app/jobs/compute_trending.py`, `scripts/validate-analytics-contract.mjs` | Implemented and guarded; live retention/trending jobs need deployed datastore verification |
| 14-16. Technical architecture | React Native/Expo mobile, FastAPI/PostGIS/Redis backend, feature-based architecture, thin route files, no production `any` or class components | `mobile/package.json`, `backend/pyproject.toml`, app directory structure, `scripts/validate-static-architecture.mjs`, `scripts/validate-runtime-manifests.mjs` | Implemented; frontend/backend dependency installs and type/lint/test jobs remain blocked |
| 17. Database plan | PostgreSQL/PostGIS schema, migrations, indexes, constraints | `backend/app/models.py`, `backend/migrations/versions/0001_initial.py`, `scripts/validate-backend-migration-schema.mjs` | Implemented and dependency-free guarded; live migration/readiness smoke required |
| 18. API design | Auth, preferences, discovery, places, saved, events, admin endpoints | `backend/app/modules/*/*_router.py`, frontend API clients, `scripts/validate-api-contract.mjs`, `scripts/validate-backend-route-responses.mjs` | Implemented and guarded |
| 19-20. Discovery and caching flow | Redis discovery cache, provider refresh, DB upsert, ranking, mobile local cache, provider cost controls | `backend/app/modules/discovery/discovery_service.py`, `mobile/src/modules/discovery/discoveryCache.ts`, `scripts/validate-discovery-ranking-contract.mjs`, `scripts/validate-provider-contract.mjs` | Implemented and guarded; real provider/cache smoke required |
| 21-22. Privacy and security | Minimal location storage, secure token storage, delete account, auth, rate limits, headers, secret validation, admin RBAC/audit logs | `backend/app/core/*`, `backend/app/modules/users/*`, `mobile/src/shared/api/session.ts`, `mobile/src/modules/auth/privacy.ts`, `scripts/validate-privacy-contract.mjs`, `scripts/validate-backend-security-headers.mjs`, `scripts/validate-backend-authz-contract.mjs` | Implemented and guarded; live HTTPS/secrets-manager setup required |
| 23-24. Admin and quality control | Moderation, enrichment, reports, provider freshness, quality metrics, audit logs | `admin/src/routes/*`, `admin/src/components/PlaceModerationPanel.tsx`, `backend/app/modules/admin/*`, `scripts/validate-admin-ui-schemas.mjs`, `scripts/validate-place-report-contract.mjs` | Implemented and guarded |
| 25-26. UX and poor-network behavior | Premium mobile UI, safe text formatting, stale/offline notices, cached discovery/details/saved data, recoverable-only retries | `mobile/src/modules/*`, `mobile/src/shared/utils/*`, `mobile/src/shared/api/queryRetries.ts`, `scripts/validate-mobile-ui-formatters.mjs`, `scripts/validate-discovery-ranking-contract.mjs`, `scripts/validate-itinerary-contract.mjs` | Implemented and guarded; real device/frontend test run still blocked |
| 27. Observability and analytics | Product analytics events plus backend/mobile/admin Sentry/OpenTelemetry wiring | `backend/app/core/telemetry.py`, `mobile/src/app/_layout.tsx`, `admin/src/main.tsx`, `scripts/validate-observability-contract.mjs`, `scripts/validate-analytics-contract.mjs` | Implemented; real Sentry/OTel projects and deployed smoke still required |
| 28-29. Testing and CI/CD | Unit/contract tests, CI gates, migration checks, builds, pinned runtime setup | `backend/tests/*`, `mobile/src/**/*.test.ts*`, `admin/src/**/*.test.ts*`, `.github/workflows/ci.yml`, `scripts/validate-*.mjs` | Dependency-free validator suite passes; dependency-backed tests/builds cannot run until lockfiles/dependencies exist |
| 30. Deployment environments | Local Compose, staging/production config validation, smoke runbook, rollback evidence | `docker-compose.yml`, Dockerfiles, `.env.example` files, `docs/runbooks/production-release.md`, `scripts/smoke-production-release.mjs` | Implemented as code/docs; actual staging/production provisioning and smoke evidence still required |
| 34. AI agent build instructions | Production-only code, no placeholders/TODOs, validated boundaries, feature-based modules, service/repository separation | `scripts/validate-static-architecture.mjs`, `scripts/validate-source-artifacts.mjs`, `scripts/validate-zod-strict-schemas.mjs`, `scripts/validate-backend-schema-contract.mjs` | Dependency-free guards currently pass |
| 35. Definition of Done | Tourist can open app and see real nearby places with persisted provider-backed data, ranking, details, save, preferences, admin moderation, analytics, CI/CD, staging/prod monitoring, no mock flows | All artifacts above plus real lockfiles, dependencies, EAS, secrets, infrastructure, and smoke outputs | Not complete from this workspace; external release gates remain |

## Local Verification Performed

- Current dependency-free verification for this pass completed with
  `node --test scripts/*.test.mjs` passing 537 tests. The canonical
  non-blocked local sweep is `node scripts/run-release-gates.mjs --skip-lockfiles`,
  which returns `release_gates_ok count=47` while dependency lockfiles are
  absent.
- The aggregate release gate runner is dependency-free:
  `node --test scripts/run-release-gates.test.mjs` covers deterministic gate
  discovery, fail-fast behavior, focused reruns, command aliases, explicit
  skipped-lockfile local sweeps, and CLI option parsing.
  `node scripts/run-release-gates.mjs` currently runs the strict validator
  sequence and correctly fails at the backend lockfile prerequisite until
  `backend/requirements.lock` and `backend/requirements-dev.lock` are generated
  from real registry resolution. CI workflow validation rejects
  `--skip-lockfiles` so release automation cannot use the local-only bypass.
  CI workflow validation enforces backend/frontend quality and build gates.
  CI workflow validation enforces pull_request and pushes to main.
- Python AST parsing completed successfully for backend app, tests, and migrations:
  `python_ast_ok files=113`.
- Backend bytecode compilation also completed with the direct local Python
  interpreter via `-m compileall -q backend/app backend/tests backend/migrations`
  and `PYTHONPYCACHEPREFIX` pointed outside the repository; afterward
  `node scripts/validate-source-artifacts.mjs` returns `source_artifacts_ok`.
- The post-deploy smoke script parses and exposes its help path successfully:
  `node --check scripts/smoke-production-release.mjs` and
  `node scripts/smoke-production-release.mjs --help`.
- The post-deploy smoke script has dependency-free tests for API and response
  URL safety, including credential, `@`, path-prefix, query, fragment, and
  whitespace rejection where applicable, origin-only API base URL enforcement,
  and smoke environment parsing, including category
  canonicalization and result-threshold consistency, before any deployed API
  request is made, bounded JSON response reads before parsing, JSON
  content-type enforcement, invalid UTF-8 rejection, bounded photo response byte reads, manual redirect
  mode, stale discovery rejection, open-now result enforcement, plus launch-city
  category-label, distance, and duplicate place-id response checks plus detail
  freshness recency, future-clock, contact-link, phone-number, and bounded
  photo-metadata checks:
  `node --test scripts/smoke-production-release.test.mjs`.
- Frontend `package-lock.json` prerequisites are explicit and dependency-free:
  `node --test scripts/validate-frontend-lockfiles.test.mjs` covers missing,
  unsupported, malformed, and stale lockfiles, while
  `node scripts/validate-frontend-lockfiles.mjs` fails until mobile and admin
  npm v3 `package-lock.json` files are committed with root dependency metadata
  matching each `package.json` and locked package entries with resolved URL and
  integrity metadata for every direct frontend dependency.
- Backend lockfile prerequisites are explicit and dependency-free:
  `node --test scripts/validate-backend-lockfiles.test.mjs` covers missing,
  empty, and stale lockfiles, while `node scripts/validate-backend-lockfiles.mjs`
  fails until runtime and dev pip lockfiles are committed with pinned
  constraints for declared backend dependencies, pinned transitive constraints,
  and a dev lock that carries every runtime constraint. Backend CI and Docker
  jobs run this validator before consuming those lock constraints.
- Environment contract validation is dependency-free:
  `node --test scripts/validate-env-contract.test.mjs` covers backend
  `Settings`, root/backend/admin env examples, frontend public env references,
  origin-only frontend API base URL examples/defaults, and Compose
  runtime/build wiring, while
  `node scripts/validate-env-contract.mjs` currently passes with
  `env_contract_ok`.
- Backend release configuration validation is dependency-free:
  `node --test scripts/validate-backend-release-config.test.mjs` covers
  staging/production JWT secret, JWT issuer/token lifetime, provider-key, API
  URL, observability, datastore TLS, Redis TLS, CORS origin,
  placeholder-secret, password-bearing Sentry DSN, credential-bearing URL, admin
  bootstrap password, and stable CLI operator-output checks, while
  `node scripts/validate-backend-release-config.mjs` currently passes with
  `backend_release_config_ok`.
- Observability contract validation is dependency-free:
  `node --test scripts/validate-observability-contract.test.mjs` covers
  backend Sentry/OpenTelemetry wiring, FastAPI instrumentation, mobile/admin
  Sentry initialization, and HTTPS DSN helper guardrails, while
  `node scripts/validate-observability-contract.mjs` currently passes with
  `observability_contract_ok`.
- Analytics contract validation is dependency-free:
  `node --test scripts/validate-analytics-contract.test.mjs` covers
  backend/mobile event alignment, anonymous session bounds, coordinate rounding,
  metadata limits, mobile place-detail time-spent caps, rate limiting,
  persistence constraints, implicit personalization affinity inputs, trending
  inputs, and bounded observable retention cleanup backed by a leading
  `created_at` index, while
  `node scripts/validate-analytics-contract.mjs`
  currently passes with `analytics_contract_ok`.
- Privacy contract validation is dependency-free:
  `node --test scripts/validate-privacy-contract.test.mjs` covers account
  deletion routing, write limiting, backend PII cleanup, deleted-user auth
  guards, deleted-state DB constraints, mobile local-data cleanup, and privacy
  documentation, while `node scripts/validate-privacy-contract.mjs` currently
  passes with `privacy_contract_ok`.
- AI contract validation is dependency-free:
  `node --test scripts/validate-ai-contract.test.mjs` covers OpenAI optionality,
  bounded provider-fact prompt input, no-invented-facts prompting, strict
  structured output, source-field attribution, OpenAI response redirect
  rejection, JSON content-type enforcement, persistence constraints, and AI
  smoke safety, while `node scripts/validate-ai-contract.mjs` currently passes
  with `ai_contract_ok`.
- Provider contract validation is dependency-free:
  `node --test scripts/validate-provider-contract.test.mjs` covers Google
  Places field masks, budget reservation, provider metrics, photo-proxy safety,
  provider JSON redirect/content-type rejection, fail-soft place refresh
  provider cleanup after paid details calls, provider schema bounds, and
  normalizer bounds, while
  `node scripts/validate-provider-contract.mjs` currently passes with
  `provider_contract_ok`.
- Place-report contract validation is dependency-free:
  `node --test scripts/validate-place-report-contract.test.mjs` covers the
  public report review threshold, needs-review moderation update, Google-backed
  refresh enqueueing, public-place validation, service-owned commit, and mobile
  report-description input/state bounds, while
  `node scripts/validate-place-report-contract.mjs` currently passes with
  `place_report_contract_ok`.
- Preferences contract validation is dependency-free:
  `node --test scripts/validate-preferences-contract.test.mjs` covers the
  backend/mobile editable preference field set, strict mobile update payloads,
  additive-tolerant mobile preference responses, language normalization,
  accessibility needs, avoided categories, and food restrictions, while
  `node scripts/validate-preferences-contract.mjs` currently passes with
  `preferences_contract_ok`.
- Secret hygiene validation is dependency-free:
  `node --test scripts/validate-secret-hygiene.test.mjs` covers the validator,
  while `node scripts/validate-secret-hygiene.mjs` currently passes with
  `secret_hygiene_ok`. The check rejects high-confidence private key, cloud
  token, and provider API-key patterns in text files, and keeps env-example
  secret values blank or approved placeholders.
- Runtime manifest validation is dependency-free:
  `node --test scripts/validate-runtime-manifests.test.mjs` covers the
  validator, while `node scripts/validate-runtime-manifests.mjs` currently
  passes with `runtime_manifests_ok`. The check keeps backend Python metadata
  aligned to Python 3.12, backend dev tooling metadata aligned to `ruff`,
  `mypy`, and `pytest`, and mobile/admin package engines plus CI quality/build
  scripts aligned to Node 22 and npm 10.
- Backend migration schema validation is dependency-free:
  `node --test scripts/validate-backend-migration-schema.test.mjs` covers the
  validator, while `node scripts/validate-backend-migration-schema.mjs`
  currently passes with `backend_migration_schema_ok`. The check ensures model
  table names, mapped column names, foreign keys, explicit constraint names,
  explicit index names, and PostGIS usage are represented in committed Alembic
  revisions before Python dependencies are installed, and rejects missing or
  duplicate revision ids, dangling `down_revision` references, and multiple
  migration heads. It also requires non-pass downgrade functions and verifies
  created tables/indexes are dropped by the same revision's downgrade.
- API contract validation is dependency-free:
  `node --test scripts/validate-api-contract.test.mjs` covers plan-required
  backend endpoints, router registration, and mobile/admin API client path
  drift, including rejection of raw or generic template interpolation in
  frontend API paths unless the dynamic path segment uses `uuidPathSegment(...)`
  or a terminal normalized query suffix, while
  `node scripts/validate-api-contract.mjs` currently passes with `api_contract_ok`.
- Discovery ranking contract validation is dependency-free:
  `node --test scripts/validate-discovery-ranking-contract.test.mjs` covers
  deterministic weights, open/min-rating/closed/avoided filters,
  temporary-closure downgrades and open-now exclusion, closing-soon and
  opening-later hour proximity scoring, low-rated non-landmark filtering with
  landmark and hidden-gem exceptions, few-review quality downgrades with
  hidden-gem exceptions, provider-confidence and admin-reviewed enrichment
  quality boosts, open-report quality penalties backed by repository report
  counts, generic uncurated-place tourist relevance downgrades,
  recommendation reasons, travel-pace duration matching, explicit
  food-restriction metadata matching, cache keys including report-state tokens,
  provider refresh fallback, fail-soft provider cleanup after paid search,
  walkable radius caps, bounded discovery cache TTL/provider stale-window
  settings, and schema bounds, while
  `node scripts/validate-discovery-ranking-contract.mjs` currently passes with
  `discovery_ranking_contract_ok`.
- Itinerary contract validation is dependency-free:
  `node --test scripts/validate-itinerary-contract.test.mjs` covers saved-place
  deduplication, nearest-stop ordering, route stop caps, walking/transit
  estimates including invalid speed/buffer rejection, bounded travel-time
  display labels, closed-place warnings, invalid-route feedback, mode-specific
  directions-tap analytics, and safe Google Maps directions URL construction,
  while
  `node scripts/validate-itinerary-contract.mjs` currently passes with
  `itinerary_contract_ok`.
- Mobile UI formatter validation is dependency-free:
  `node --test scripts/validate-mobile-ui-formatters.test.mjs` covers distance,
  rating/review-count, price-level, visit-duration, display-label, text-snippet,
  category-label schema, map/detail place-text usage including detail body
  sections, opening-hour lines, and phone labels, auth avatar public external
  URL schema boundaries, shared button accessibility
  prop forwarding, bounded accessible labels and hints for discovery filter
  chips, onboarding chips/actions, clustered map markers, category legends,
  preview links, discovery
  place-card actions, saved route/collection controls, account/preference form actions and text inputs, and place-detail
  links/chips plus
  directions/save/share/custom-list/report actions, and account auth-provider
  display usage. The formatter guardrails reject missing, non-finite, negative,
  unsafe, non-integer, out-of-range, oversized, blank, and malformed values where
  applicable, while
  `node scripts/validate-mobile-ui-formatters.mjs` currently passes with
  `mobile_ui_formatters_ok`.
- Admin UI schema/display/text/number/timestamp/metadata validation is dependency-free:
  `node --test scripts/validate-admin-ui-schemas.test.mjs` covers admin
  category-label trimming, deduplication, item length bounds, and provider
  category array bounds, plus shared admin display-label length, separator
  sanitization, title-casing, bounded and control/whitespace-normalized
  login-error/report/moderation-card/quality-dashboard text snippets, moderation-card
  place names, addresses, statuses, action errors, and quality metric cards are
  layout-constrained,
  bounded audit IP-address display, truncation or wrapping constraints for
  report, quality, and audit table cells, bounded integer/decimal
  formatting, opening-hours text normalization, moderation free-form text/list
  and numeric input string bounds, normalized place-filter input state and query keys, shared UTC timestamp
  formatting, audit metadata display bounds, and route usage, while
  `node scripts/validate-admin-ui-schemas.mjs` currently passes with
  `admin_ui_schemas_ok`.
- Backend authorization contract validation is dependency-free:
  `node --test scripts/validate-backend-authz-contract.test.mjs` covers admin,
  authenticated, optional, public, and new-route-without-policy cases, while
  `node scripts/validate-backend-authz-contract.mjs` currently passes with
  `backend_authz_contract_ok`.
- Backend route rate-limit contract validation is dependency-free:
  `node --test scripts/validate-backend-rate-limit-contract.test.mjs` covers
  global middleware, auth, write, endpoint-specific, and
  new-route-without-policy cases, while
  `node scripts/validate-backend-rate-limit-contract.mjs` currently passes
  with `backend_rate_limit_contract_ok`.
- Backend route response validation is dependency-free:
  `node --test scripts/validate-backend-route-responses.test.mjs` covers
  response-model, no-content, raw-response, missing-validation, and stable
  framework/unhandled-exception public-envelope cases plus raw-exception
  `ApiError` message rejection, while
  `node scripts/validate-backend-route-responses.mjs` currently passes with
  `backend_route_responses_ok`.
- Backend Pydantic schema strictness validation is dependency-free:
  `node --test scripts/validate-backend-schema-contract.test.mjs` covers the
  shared `StrictModel` configuration and rejects direct `BaseModel` use outside
  that shared base, while `node scripts/validate-backend-schema-contract.mjs`
  currently passes with `backend_schema_contract_ok`.
- Frontend Zod schema strictness validation is dependency-free:
  `node --test scripts/validate-zod-strict-schemas.test.mjs` covers permissive,
  strict, nested, and test-only schema cases, while
  `node scripts/validate-zod-strict-schemas.mjs` currently passes with
  `zod_strict_schemas_ok`.
- Source artifact validation is dependency-free:
  `node --test scripts/validate-source-artifacts.test.mjs` covers the
  validator, while `node scripts/validate-source-artifacts.mjs` currently
  passes with `source_artifacts_ok`. The check rejects compiled Python bytecode,
  Python test/linter cache directories, dependency folders, virtual
  environments, frontend build/cache outputs, coverage artifacts, and common
  local metadata files from the source tree.
- Ignore policy validation is dependency-free:
  `node --test scripts/validate-ignore-policy.test.mjs` covers generated
  artifact ignores, lockfile-ignore regressions, and explicit lockfile unignore
  rules, while `node scripts/validate-ignore-policy.mjs` currently passes with
  `ignore_policy_ok`.
- Architecture documentation validation is dependency-free:
  `node --test scripts/validate-architecture-docs.test.mjs` covers runtime
  components, data flow, provider policy, and AI policy, while
  `node scripts/validate-architecture-docs.mjs` currently passes with
  `architecture_docs_ok`.
- Privacy/security documentation validation is dependency-free:
  `node --test scripts/validate-privacy-security-docs.test.mjs` covers
  location minimization, auth/token handling, account deletion, API protection,
  admin security, and secret policy, while
  `node scripts/validate-privacy-security-docs.mjs` currently passes with
  `privacy_security_docs_ok`.
- README validation is dependency-free:
  `node --test scripts/validate-readme.test.mjs` covers README headings,
  dependency-free gate commands, lockfile and runtime prerequisites, smoke
  commands, and documentation links, while `node scripts/validate-readme.mjs`
  currently passes with `readme_ok`.
- Deployment documentation validation is dependency-free:
  `node --test scripts/validate-deployment-docs.test.mjs` covers deployment
  headings, local gate commands, Compose/admin bootstrap commands,
  staging/production datastore/TLS/EAS/provider-budget prerequisites, rollback
  requirements, and smoke options, while
  `node scripts/validate-deployment-docs.mjs` currently passes with
  `deployment_docs_ok`.
- Verification documentation validation is dependency-free:
  `node --test scripts/validate-verification-docs.test.mjs` covers verification
  headings, local command evidence, blocked-environment prerequisites, and
  production release requirements, while
  `node scripts/validate-verification-docs.mjs` currently passes with
  `verification_docs_ok`.
- Production readiness audit validation is dependency-free:
  `node --test scripts/validate-production-readiness-audit.test.mjs` covers
  audit headings, evidence rows, local gate commands, remaining release gates,
  and the completion decision, while
  `node scripts/validate-production-readiness-audit.mjs` currently passes with
  `production_readiness_audit_ok`.
- Dependabot config validation is dependency-free:
  `node --test scripts/validate-dependabot-config.test.mjs` covers the
  validator, while `node scripts/validate-dependabot-config.mjs` currently
  passes with `dependabot_config_ok`. The check keeps weekly dependency update
  coverage for GitHub Actions, backend Python packages, mobile/admin npm
  packages, and backend/admin Docker base images.
- CodeQL workflow validation is dependency-free:
  `node --test scripts/validate-codeql-workflow.test.mjs` covers the
  validator, while `node scripts/validate-codeql-workflow.mjs` currently passes
  with `codeql_workflow_ok`. The check keeps Python and JavaScript/TypeScript
  static analysis wired into pull requests, main-branch pushes, and a weekly
  schedule with pinned CodeQL actions.
- Production release runbook validation is dependency-free:
  `node --test scripts/validate-release-runbook.test.mjs` covers the validator,
  while `node scripts/validate-release-runbook.mjs` currently passes with
  `release_runbook_ok`. The check keeps manual approval, backup, migration,
  smoke-test, launch-city coordinate/minimum-results, ranked-result
  explanation, city-quality review, monitoring, EAS update, and rollback
  requirements documented in
  `docs/runbooks/production-release.md`.
- Release gate coverage validation is dependency-free:
  `node --test scripts/validate-release-gate-coverage.test.mjs` covers the
  validator, while `node scripts/validate-release-gate-coverage.mjs` currently
  passes with `release_gate_coverage_ok`. The check requires every non-test
  `scripts/validate-*.mjs` gate to appear in the README, deployment guide,
  production release runbook, and CI workflow.
- Backend readiness validation is dependency-free:
  `node --test scripts/validate-backend-readiness.test.mjs` covers health,
  readiness, Redis ping, database connectivity, exact Alembic head matching,
  stable 503 errors, and Docker `/ready` healthcheck requirements, while
  `node scripts/validate-backend-readiness.mjs` currently passes with
  `backend_readiness_ok`.
- Backend worker/scheduler validation is dependency-free:
  `node --test scripts/validate-backend-worker-scheduler.test.mjs` covers
  Dramatiq actor imports, scheduled trending/cleanup/provider-refresh jobs,
  typed scheduler failure logging, sleep bounds, and Compose worker/scheduler
  commands, while `node scripts/validate-backend-worker-scheduler.mjs`
  currently passes with `backend_worker_scheduler_ok`.
- Pull request template validation is dependency-free:
  `node --test scripts/validate-pr-template.test.mjs` covers the validator,
  while `node scripts/validate-pr-template.mjs` currently passes with
  `pr_template_ok`. The check keeps verification, dependency-lockfile and
  mobile EAS release-config, migration, config, privacy/security,
  provider-cost, observability, rollout, and rollback review prompts in
  `.github/pull_request_template.md`.
- CI workflow validation is dependency-free:
  `node --test scripts/validate-ci-workflow.test.mjs` covers the validator,
  while `node scripts/validate-ci-workflow.mjs` currently passes with
  `ci_workflow_ok`. The validator guards required jobs, top-level `contents:
  read` permissions, workflow/ref concurrency cancellation, bounded job
  timeouts, Python 3.12, Node 22 for Node-based jobs including Docker image
  validation, backend/frontend quality and build gates, the full
  production-config validator suite, and Docker config/build gates.
- Admin Nginx security config validation is dependency-free:
  `node --test scripts/validate-admin-nginx-config.test.mjs` covers the
  validator, while `node scripts/validate-admin-nginx-config.mjs` currently
  passes with `admin_nginx_config_ok`.
- Backend API security header validation is dependency-free:
  `node --test scripts/validate-backend-security-headers.test.mjs` covers
  middleware wiring, baseline headers, production-only HSTS/CSP, cache-control,
  UUID-only place-photo proxy cache exceptions, and header override
  preservation, while
  `node scripts/validate-backend-security-headers.mjs` currently passes with
  `backend_security_headers_ok`.
- Backend request body limit validation is dependency-free:
  `node --test scripts/validate-backend-request-limits.test.mjs` covers
  middleware wiring, write-method scoping, declared `Content-Length` rejection,
  streamed-body cap enforcement, bounded-body replay, and the stable 413 error
  envelope, while `node scripts/validate-backend-request-limits.mjs` currently
  passes with `backend_request_limits_ok`.
- Docker build context validation is dependency-free:
  `node --test scripts/validate-docker-contexts.test.mjs` covers the validator,
  while `node scripts/validate-docker-contexts.mjs` currently passes with
  `docker_contexts_ok`. Backend and admin `.dockerignore` files exclude env
  files, dependency folders, caches, logs, local database files, and test/build
  artifacts that should not enter image build contexts.
- Dockerfile runtime hardening validation is dependency-free:
  `node --test scripts/validate-dockerfiles.test.mjs` covers the validator,
  including the backend runtime `curl` healthcheck dependency, apt cleanup, and
  admin Docker build-time API URL validation,
  while `node scripts/validate-dockerfiles.mjs` currently passes with
  `dockerfiles_ok`.
- Compose runtime hardening validation is dependency-free:
  `node --test scripts/validate-compose-security.test.mjs` covers the validator,
  while `node scripts/validate-compose-security.mjs` currently passes with
  `compose_security_ok`. The validator covers `init: true`,
  `pids_limit: 256`, read-only app containers, no-new-privileges, dropped Linux
  capabilities, Python `/tmp` tmpfs, and admin Nginx tmpfs mounts for `/tmp`,
  `/var/cache/nginx`, `/var/run`, and `/var/log/nginx`.
- Compose runtime topology validation is dependency-free:
  `node --test scripts/validate-compose-runtime.test.mjs` covers PostGIS and
  Redis runtime services, persistence, healthchecks, one-shot migrations,
  backend app-factory startup/readiness, and admin build args/dependencies,
  while `node scripts/validate-compose-runtime.mjs` currently passes with
  `compose_runtime_ok`.
- Backend CLI exposes `places-admin smoke-ai --confirm-paid-call` for a real
  OpenAI structured-output smoke using bounded factual sample input without
  persisting data.
- Static architecture guard passes with `static_architecture_ok`, enforcing no
  production TypeScript `any`, no React class components, no unexpected
  non-route frontend default exports, thin non-layout Expo route files, no
  production placeholder implementation markers, no fake/mock provider
  patterns in production paths, no direct frontend `fetch` calls outside
  shared API clients, no broad TypeScript, ESLint, or Python suppression
  comments, no production debug output such as frontend `console.*`/`debugger`
  or backend `print(...)` outside the CLI, no database commits inside backend
  HTTP routers, and no repository construction in backend router bodies outside
  service dependency factories or service-to-repository reach-through from routers.
  It also rejects raw frontend `Error.message` rendering before UI display and
  prevents admin UI components from writing access/refresh tokens outside the
  shared API client, enforces fail-soft admin token storage helpers inside that
  client including blocked access to the browser storage object, enforces
  fail-soft admin auth-expired event dispatch and listener subscriptions,
  enforces immediate local admin-session cleanup before server logout waits
  plus fail-soft admin logout reloads, enforces fail-soft mobile SecureStore
  session helpers, and rejects raw mobile native URL opens outside the shared
  URL opener, direct native text sharing outside the shared bounded share
  helper, direct NetInfo subscriptions outside the shared fail-soft network
  helper, and raw mobile `localStorage` imports/calls outside the shared
  fail-soft storage helpers. The guard has dependency-free fixture coverage in
  `node --test scripts/validate-static-architecture.test.mjs`, while
  `node scripts/validate-static-architecture.mjs` currently passes with
  `static_architecture_ok`.
- Backend request/provider/AI contract schemas now fail closed on unknown JSON
  fields through a shared strict Pydantic model configuration.
- Docker Compose rendering completed successfully with:
  `docker compose --env-file .env.example config`.
  The rendered app-owned services include `init: true`, `pids_limit: 256`,
  `read_only: true`, `cap_drop: [ALL]`,
  `security_opt: [no-new-privileges:true]`, and expected tmpfs mounts.
- GitHub Actions service health checks now use the configured Postgres
  database/user and Redis `PING`, matching the local Compose health-check
  intent.
- Production admin Nginx CSP/security headers are guarded by a dependency-free
  validator that requires production HSTS and rejects localhost, `http:`,
  `unsafe-inline`, and `unsafe-eval` production CSP allowances; local Docker
  uses `admin/nginx.local.conf` for the local backend exception.
- Backend API security/privacy headers are guarded by a dependency-free
  validator that requires the FastAPI middleware, baseline response headers,
  production-only HSTS and `default-src 'none'` CSP, no-store API cache
  headers, and the UUID-only place-photo proxy cache exception.
- The admin Docker image now serves Nginx as the non-root `nginx` user on
  unprivileged container port `8080`, while local Compose still exposes the
  dashboard at `http://localhost:5173`.
- Mobile release configuration is now checked by a dependency-free Node script
  that requires a canonical `https://u.expo.dev/<project-uuid>` EAS Update URL
  with no query, fragment, or extra path segments, matching EAS project UUID,
  explicit runtime version configuration, non-placeholder native iOS/Android app
  identifiers, EAS CLI 14.0.0 or newer, remote app version source,
  internal development/preview distributions, production auto-increment, a
  production submit profile, and distinct preview/production channels. The
  validator has
  dependency-free Node test coverage in
  `scripts/validate-mobile-release-config.test.mjs`.
- Backend API response security/privacy headers were added for no-sniff,
  frame denial, referrer suppression, permissions policy, production HSTS/CSP,
  no-store caching on non-photo API responses, and a cache exception limited to
  the UUID place-photo proxy route.
- Backend public error envelopes sanitize and bound error codes/messages,
  normalize application error status codes to valid HTTP error statuses,
  collapse control characters and whitespace in public messages before
  bounding, validation failures and framework HTTP errors use stable public
  envelopes, unhandled exceptions are captured to Sentry and returned as stable
  `500 internal_server_error` envelopes, invalid query helpers use stable public
  messages instead of raw exception text, and mobile/admin API clients reject
  malformed or oversized backend error envelopes before surfacing them to UI
  state. The mobile/admin API clients also collapse control characters and
  whitespace in public API error messages before UI display, and their direct
  client error constructors normalize and bound message, code, and status
  fields before downstream UI or retry logic can consume them. Mobile/admin API
  clients also skip malformed, non-JSON content-type, or oversized JSON
  response bodies before schema parsing, reject declared oversized JSON
  responses from `Content-Length` before reading the body, convert malformed
  successful response payloads into stable `invalid_response` client errors
  instead of raw schema exceptions, and reject unserializable or oversized JSON
  request bodies before fetch. Mobile/admin API clients also disable automatic
  redirects for API requests so credentials and response parsing do not follow
  unexpected redirect targets, and mobile/admin fetch failures are normalized into
  bounded timeout or network client errors without assuming `DOMException`
  exists before retry/UI handling.
- Mobile/admin API wrappers validate and canonicalize UUID path segments before
  building dynamic place/report routes, and optional analytics place IDs are
  validated or omitted before event submission.
- Backend write-path request bodies are capped before route parsing and return a
  stable `413 request_body_too_large` public error envelope when the declared or
  streamed body exceeds the API limit, or when the client disconnects before a
  complete write-path body can be replayed safely.
- Backend API schemas for discovery, analytics, provider/place data, admin
  scores, trending scores, and AI prompt inputs explicitly reject `NaN` and
  infinite float values. Repository numeric conversion also drops non-finite
  persisted place numbers before ranking/response construction. Database
  constraints reject PostgreSQL numeric `NaN` values for stored place ratings
  and internal scores, enrichment scores, analytics event coordinates, and
  trending scores.
  The admin and mobile frontends also reject non-finite discovery,
  place-detail, admin score, and trending-score response or mutation values
  before rendering or submission.
- Rate-limit client identifiers are trimmed, IP-validated, canonicalized, and
  bounded for direct and trusted forwarded client values before they are used in
  Redis keys, with malformed, non-IP, scoped, or oversized values falling back
  to `unknown`.
- The Redis rate-limit key prefix is bounded and restricted to key-safe
  letters, numbers, dots, underscores, and hyphens at configuration load time.
- The shared Redis rate-limit primitive reserves requests with a single Redis
  script, applies the limiter TTL in the same operation, repairs missing TTLs on
  legacy counters, deletes corrupted or negative counter values before
  reservation, and rejects over-limit attempts without incrementing counters
  further.
- Nearby discovery now enforces a Redis-backed per-user/session/IP throttle
  before cache reads, database search, or paid provider refresh work. The
  `discovery_rate:*` limiter key hashes the actor identity so raw anonymous
  session ids are not written into Redis keys or mixed with discovery response
  cache keys. Discovery throttling fails closed when Redis cannot enforce the
  limit, preventing limiter outages from opening the paid provider path.
- Place-report and photo-proxy route-level limiter keys hash actor and place
  identity values, keeping raw user IDs, client IPs, and place IDs out of Redis
  limiter keys.
- Auth, discovery, report, and analytics event ingestion use fail-closed Redis rate
  limiting, so sensitive write-path requests are rejected or dropped instead of
  accepted when Redis cannot enforce per-actor limits. Normal user-facing
  request rate limiting remains fail-open for availability.
- Auth refresh and logout endpoints also use fail-closed route-level limits
  with hashed client IP components and case-sensitive hashed refresh-token
  subjects, so raw client IPs and submitted tokens are not written to Redis
  keys and token casing is preserved for limiter buckets.
- Auth token-issuing and token-revocation writes now commit inside
  `AuthService`, and active refresh-token rows are locked during rotation,
  preserving refresh-token reuse revocation commits while keeping auth routes
  focused on HTTP dependency injection and fail-closed auth rate limits. Guest
  account upgrades row-lock and re-check the current user before credentials
  are written, and duplicate-email database uniqueness races are rolled back
  into the stable `409 email_exists` API response. Login and refresh also lock
  the user row before issuing replacement refresh tokens, and account deletion
  locks the same row before deleting refresh tokens so concurrent token issuance
  cannot survive account deletion. Saved-place, preference, authenticated
  analytics, authenticated report, and audited admin mutations use the shared
  active-user row lock before writing user-linked data, so in-flight writes
  cannot recreate saved/preference/event/report/audit links after deletion
  commits.
- Saved-place save/unsave mutations, preference updates, account deletion,
  admin place/report mutations, and admin provider refreshes use shared
  fail-closed per-user write limits with hashed user-id buckets before database
  writes or provider calls.
- Admin moderation, enrichment, metadata, and report-status writes now commit
  through `AdminService` after their audit-log records are queued.
- Admin list, report, quality-metric, stale-provider, trending, and audit-log
  read endpoints now delegate response assembly through `AdminService`, and
  admin pending/filtered place lists load joined `PlaceRecord` rows instead of
  issuing one place-detail query per result.
- Admin provider-refresh writes now commit through `PlacesService` after the
  provider refresh audit-log record is queued.
- Public photo proxy requests enforce fail-closed client/place/photo Redis
  limits with hashed photo resource-name buckets before stored-photo
  validation, database lookup, or outbound Google media requests.
- Backend readiness now requires a successful Redis ping response, bounded Redis
  and database probe time, database connectivity, and an exact match between the
  database's Alembic revision set and the repository migration heads. The
  dependency-free migration validator also rejects invalid committed revision
  graphs and pass-only downgrade functions before dependency installation.
- Mobile/admin token refresh handling was hardened so transient refresh failures
  such as network errors, rate limits, and 5xx responses do not clear sessions.
  Parallel authenticated `401` responses also share one in-flight refresh
  request, preventing normal request bursts from reusing a rotated refresh
  token.
- Mobile auth bootstrap can restore the last validated user profile from a
  timestamped cache for recoverable network, timeout, rate-limit, and server
  startup failures, and clears malformed, future-dated, expired, or legacy raw
  cached-user entries before fallback use without clearing cached discovery,
  place-detail, saved-place, or preference data. Local client validation errors
  do not use the cached-user fallback. Bootstrap now also requires a complete
  access/refresh token pair before calling `/auth/me` or using that cached-user
  fallback, clearing partial legacy SecureStore sessions and creating a fresh
  guest session instead. The shared mobile session helpers fail closed when
  SecureStore token reads throw, ignore delete failures during cleanup, and
  clear partial credentials before returning a stable storage-failure error
  when token writes fail. Mobile session writes are serialized, and logout,
  account-deletion, and auth-expiry paths invalidate in-flight bootstraps so
  stale guest-session or cached-user async work cannot restore tokens or user
  state after cleanup. The auth-expired notifier also isolates failing UI
  subscribers so one listener cannot block the remaining logout/session-reset
  observers. The admin auth-expired browser notification and listener lifecycle
  are best-effort, so blocked event construction, dispatch, listener
  registration, or listener cleanup cannot prevent token cleanup or replace
  stable refresh errors. Admin logout reloads are also best-effort after local
  session cleanup. The admin root validates the `#root` element before mounting
  React, and `scripts/validate-admin-ui-schemas.mjs` guards that bootstrap
  contract.
- User display names are trimmed and length-bounded across backend registration,
  admin bootstrap, repository writes, backend response schemas, the users table
  constraint, and mobile/admin response schemas. User avatar URLs are restricted
  to public-host credential-free HTTP(S) at backend/mobile/admin response
  boundaries, while the users table constraint still enforces the stored
  credential-free HTTP(S) shape. User emails are normalized through shared validation
  at auth, admin bootstrap, and repository write boundaries; mobile/admin
  response schemas now also reject overlong emails before session caching, while
  the mobile account form caps email, display-name, and password draft state
  with shared auth limits, clears credentials after session transitions, and
  clears password state after failed account requests; the admin login form caps
  email/password draft state with the same shared auth limits before submission,
  clears credential form state after session transitions and failed password
  submissions, revokes newly issued refresh tokens when token storage fails, and
  the users table enforces email format plus valid `email`, `guest`, and
  `deleted` auth-state combinations.
  Stored password hashes are constrained to Argon2-family hash strings.
  Admin bootstrap passwords reject missing, short, whitespace-containing,
  placeholder, example, and test-style values before hashing, and that CLI
  boundary is guarded by the backend release-config validator. Admin bootstrap
  email/display-name and AI smoke input failures now use stable operator
  messages instead of raw validator exception text.
  Mobile/admin auth requests normalize and bound account fields before calling
  auth endpoints, and account forms cap email, display-name, and password input
  lengths before storing draft state where those fields are present. Mobile account identity display is
  bounded and control/whitespace-normalized through the shared text snippet formatter. Mobile account actions guard duplicate
  login, registration, guest-mode, and account-deletion submissions, including
  the preferences screen's account-data deletion entry point.
- Mobile discovery caches are timestamped and capped by a 7-day freshness policy;
  discovery, place-detail, and saved-place freshness helpers reject negative,
  fractional, future-dated, and expired cache timestamps before offline fallback;
  cached stale discovery responses show the same stale-result notice as live
  stale responses; cached discovery results are only shown while refresh is in
  progress or after recoverable network, timeout, rate-limit, and server
  failures, excluding local client validation errors;
  mobile query online status and the discovery screen's offline state subscribe
  through a shared fail-soft NetInfo helper; the discovery screen treats both
  disconnected and internet-unreachable states as offline before showing
  poor-network recovery UI;
  malformed, oversized, schema-invalid, and expired local discovery cache
  entries are removed before reuse while location/filter signature mismatches
  are ignored without deleting the last valid cache envelope;
  local privacy cleanup removes the authenticated-user cache plus legacy v3/v4/v5
  and current v6 discovery cache keys.
- Mobile MMKV JSON cache reads and writes are size-bounded before parsing or
  persisting authenticated-user, discovery, place-detail, and saved-place cache
  envelopes, and cache reads, writes, deletes, session cleanup, and preference
  prompt persistence use fail-soft local-storage helpers instead of direct MMKV
  calls; static architecture checks reject raw mobile `localStorage` access
  outside that helper boundary.
- Backend discovery Redis cache payloads are capped at 1 MB before string or
  byte cache values are parsed as JSON, and oversized fresh discovery responses
  are skipped instead of being written back to Redis. Present Redis cache values
  that are empty, oversized, non-text, or invalid UTF-8 are deleted before
  recomputing discovery, so corrupted entries do not linger until TTL expiry.
- Mobile discovery React Query keys and offline cache signatures share
  canonicalized filters, sorted category arrays, normalized language tags, and
  effective radius values to avoid tiny GPS jitter, category-order differences,
  language-tag casing differences, or distance-filter changes causing avoidable
  cache churn or stale result reuse.
- Backend and mobile discovery response schemas cap result arrays at the same
  50-item maximum as discovery requests, so cache or provider fallback paths
  cannot return unbounded discovery payloads.
- Backend discovery Redis cache reads accept UTF-8 byte payloads as well as
  decoded strings, while invalid byte sequences or non-text cache values are
  ignored before response-schema validation. Validated cached responses marked
  `stale=true` are deleted before recomputing discovery. Provider-failure
  database fallbacks are returned with `stale=true` but are not written back to
  Redis, so the next request can retry the provider instead of reusing a
  degraded fallback for the full discovery TTL.
- Backend and mobile discovery category filters both slug, deduplicate, and sort
  values, so equivalent category sets produce stable request payloads and
  backend cache keys. The backend request schema also rejects raw category
  arrays above the supported 12-item maximum before normalization. Inactive
  `open_now` and `walkable` boolean filters are canonicalized away at backend
  and mobile boundaries so off-toggle states do not create distinct cache
  signatures. Mobile discovery query keys and persisted cache signatures also
  include a bounded, canonical preference signature covering interests, budget,
  walking preference, travel pace, language, avoided categories, food
  restrictions, and accessibility needs.
- The mobile discovery API wrapper validates and rounds request coordinates,
  result limits, filters, and language tags before sending nearby-discovery
  requests. The backend discovery request schema also rounds accepted
  coordinates to the same stable 5-decimal precision before
  provider/database/cache work, and the provider search-input contract applies
  the same precision plus guarded V1 smart-category mappings before paid Google
  Places calls.
- Current-location requests distinguish granted, denied, and unavailable native
  location outcomes, so temporary native failures are not recorded as
  permission denials. Manual location fallback trims, collapses whitespace,
  length-bounds, and rejects unsafe URL-like or non-searchable city/address
  geocode queries, then rejects or rounds non-finite or out-of-range
  geocoder/current-location coordinates before updating discovery state. The
  discovery screen caps manual-location draft state at the same query length,
  prevents duplicate location/geocoder requests while they are in flight, and
  formats selected location labels before rendering. `scripts/validate-discovery-ranking-contract.mjs`
  guards the first-open permission explanation, permission grant/denial
  analytics with unavailable native-location failures recorded separately as
  `location_unavailable`, bounded manual fallback, coordinate
  validation/rounding, and rendered selected-location labels plus fail-soft
  network subscription behavior before frontend dependencies are installed.
- Mobile place-detail caches are timestamped, capped by a 7-day freshness
  policy, and ignored/removed when malformed, future-dated, expired, or still
  using the legacy raw-detail cache shape. Place-detail cache fallback now
  applies only to recoverable network, timeout, rate-limit, and server failures,
  and no longer masks local client validation, 401/404, or schema issues.
- Mobile saved-place caches are timestamped, capped by a 7-day freshness
  policy, and ignored/removed when malformed, future-dated, expired, or still
  using the legacy raw saved-list cache shape. Saved-place cache fallback now
  applies only while a refresh is in progress or after recoverable network,
  timeout, rate-limit, and server failures, so stale saved-list data no longer
  masks local client validation, auth, or schema failures. Successful mobile
  save/unsave mutations also evict the current user's persisted saved-list
  cache before query invalidation, so recoverable fallbacks cannot restore
  pre-mutation saved data.
- Mobile registration no longer retries as anonymous after an auth failure, so
  guest-to-account upgrade issues surface instead of silently creating a new
  account detached from guest saves/preferences.
- Backend photo proxying now rejects non-bitmap provider responses and provider
  images above the proxy byte cap before returning image data. Google photo
  media redirects are followed manually only after the `Location` target is
  bounded, HTTPS, credential-free, and under an explicit Google-owned host
  suffix.
- Google provider photo resource names are trimmed, length-bounded, restricted
  to expected `places/.../photos/...` resource paths, filtered during provider
  normalization, rechecked before backend photo URL generation, and encoded
  before outbound Google media requests.
- The public photo proxy rate-limits photo media fetches before stored-photo
  database validation and Google calls, and keeps raw actor, place, and
  provider photo resource names out of Redis keys.
- Production config now allows core discovery to run without OpenAI configured;
  AI enrichment dispatch and directly invoked missing-place enrichment jobs are
  skipped unless `OPENAI_API_KEY` is present.
- Fail-soft AI enrichment dispatch failures log the exception type so enqueue
  outages remain machine-filterable without crashing the request path.
- AI enrichment output is validated against a structured schema before use, and
  persisted enrichment rows enforce JSON array shapes and bounds for `best_for`,
  `practical_notes`, and `source_fields_used`. AI-confidence rows must retain at
  least one source field for attribution. AI provider responses must be
  non-redirect JSON content and, along with extracted output text, are
  byte/character capped before JSON parsing and schema validation.
- AI missing-place enrichment jobs clamp direct actor and enqueue-time batch
  limits to a small positive maximum before querying places for enrichment;
  discovery-triggered enrichment is queued only after provider-backed place
  writes commit.
- Background Google provider refresh and AI enrichment jobs commit each
  successful external-call result before moving to the next paid call, reducing
  wasted provider spend if a later item or worker failure aborts the job.
- AI missing-place enrichment sends a bounded allowlist of provider facts to
  OpenAI instead of the full raw provider payload. The AI prompt input model
  also trims and bounds place names, categories, addresses, price labels,
  normalizes and bounds opening-hours JSON, and bounds provider-fact JSON before prompt serialization, and
  malformed enrichment inputs are skipped without aborting the whole batch.
- AI missing-place enrichment only selects public places that are approved and
  not permanently closed, matching discovery, place detail, saved-place,
  analytics, personalization, and trending visibility rules.
- Backend, mobile, and admin production configuration now reject malformed API
  base URLs; backend staging/production `API_BASE_URL` must be origin-only, and
  CORS origins must include at least one frontend origin with each configured
  value being a valid origin without paths, query strings, credentials, or
  fragments. Public backend API, CORS, mobile, and admin API base URL checks
  reject malformed DNS hostnames plus localhost, private, link-local,
  documentation, and other non-global IP hosts in release builds or release
  environments.
- Backend release-config policy drift is now guarded by a dependency-free
  validator before backend dependencies are installed.
- Backend staging/production configuration rejects placeholder, short, or
  whitespace-containing JWT secrets.
- Backend staging/production configuration requires a real Google Places key and
  rejects short, whitespace-containing, placeholder, or test-style provider
  keys. OpenAI remains optional for core discovery, but configured
  staging/production OpenAI keys must pass the same provider-key sanity checks.
- Backend staging/production configuration now also requires a valid PostgreSQL
  `DATABASE_URL` with an explicit TLS query parameter such as `sslmode=require`
  or `sslmode=verify-full`, matching the managed PostGIS release requirement.
- Backend staging/production observability configuration now rejects malformed,
  insecure, password-bearing, query-bearing, or fragment-bearing Sentry DSNs
  and malformed, credential-bearing, or non-HTTPS OTLP exporter endpoints.
- Backend runtime identifier configuration trims and bounds `JWT_ISSUER` and
  `OPENAI_MODEL`, rejecting blank or whitespace-bearing unsafe identifiers
  before token issuance or AI calls use them.
- Mobile and admin Sentry initialization now validates configured DSNs before
  calling the SDK, ignoring unresolved environment placeholders and rejecting
  malformed, non-HTTPS, or password-bearing DSNs.
- Backend Sentry/OpenTelemetry and mobile/admin Sentry initialization wiring are
  now guarded by a dependency-free observability contract validator.
- Frontend lint configuration now rejects explicit `any` in mobile/admin
  TypeScript, enforces no default exports in mobile modules with exceptions only
  for Expo Router route files and third-party declaration shims, and rejects
  default exports in admin TypeScript modules.
- Admin provider-refresh actions now create audit logs, and admin mutations
  invalidate related places, quality, stale-provider, and audit queries.
- Admin place-list filters now trim blank city filters to `None` and
  canonicalize category filters into slug-style category identifiers before
  repository queries. Admin city filters also escape SQL `LIKE` wildcard
  characters before building literal contains searches.
- The admin frontend applies the same place-list filter normalization before
  building `/admin/places` query strings, omitting inactive filters and avoiding
  a trailing empty query string. Admin place-list React Query keys now use the
  same normalized filters, so whitespace and category-casing differences do not
  fragment equivalent admin cache entries. Admin place-list city and category
  inputs are length-capped before React state using the same frontend schema
  bounds, and programmatic filter normalization rejects oversized filters before sending a request.
- Admin audit logs enforce action name format, entity type format, metadata JSON
  object shape, canonical Postgres `inet` IP address values, and user-agent
  length at the database layer. Admin audit writes also normalize
  request-derived IP, user-agent, and bounded metadata values before
  persistence, including control-character and whitespace normalization for
  user agents, with IP addresses required to be canonical IP literals; the admin
  response schema and frontend response validation also trim, normalize, and bound
  action/entity labels, validate audit IP addresses, bound user agents, and
  truncate oversized metadata again before it reaches the audit view. The audit
  route sends IP-address display through the bounded admin text snippet
  formatter before rendering.
- Backend/admin quality response schemas normalize and bound trending and
  stale-provider place names, cities, categories, provider names, and provider
  place IDs before they reach admin quality views. Admin list-style responses
  for places, reports, quality details, stale-provider places, and audit logs
  are capped at the response-schema and frontend validation boundaries, matching
  the route query limits.
- Admin editorial tags are trimmed, deduplicated, item-bounded,
  response-bounded, and constrained as a capped JSON array on the `places`
  table.
- Admin enrichment and metadata update payloads now pass through frontend Zod
  request schemas before mutation calls, trimming optional text, dropping blank
  list items, deduplicating bounded tags, and rejecting oversized admin edits
  before they reach the backend. The admin moderation form caps free-form
  enrichment and metadata text/list inputs using those same schema-owned
  bounds before React state and submit parsing, and numeric moderation input
  strings follow the same state-before-submit boundary. Moderation cards truncate or wrap bounded place names, addresses,
  statuses, and action errors, quality metric cards truncate bounded labels and
  values, admin provider refresh controls fail closed with a warning when the
  Google Places daily provider budget status is loading, unavailable, or has no
  remaining calls, while report, quality, and audit tables truncate
  or wrap bounded display text, IDs, and metadata so long values do not stretch
  dashboard layouts.
  Status buttons are disabled while a moderation action is in flight.
- Admin and mobile API boundary schemas now reject invalid timestamp strings for
  freshness, trending, and audit fields.
- Backend, mobile, and admin place response schemas now keep generated API
  photo proxy URLs on credential-free HTTP(S) so local/test API hosts still
  work, while provider website, photo attribution, and mobile/admin avatar
  links require public HTTP(S) hosts. Matching backend response filtering
  prevents unsafe URL schemes, whitespace-contaminated URLs, embedded
  credentials, localhost/private hosts, and malformed DNS hosts from reaching
  external image/linking surfaces.
- Backend release configuration rejects embedded-credential operational
  HTTP(S) URLs for API base URL, CORS origins, and OpenTelemetry endpoint
  values before staging or production startup.
- Mobile and admin API base URL resolvers reject credentialed, path-prefixed,
  and `@`-contaminated operational URLs before any fetch calls are constructed.
- Mobile and admin API clients reject non-relative, protocol-relative,
  fragment-bearing, or whitespace-contaminated request paths before building
  fetch URLs.
- Mobile place-detail route IDs are normalized through the shared UUID path
  helper before detail queries, local cache keys, saved-place mutation payloads,
  and analytics events use them.
- User-scoped mobile discovery, preference-prompt, and saved-place cache keys
  are built only from normalized UUID user identifiers, and malformed local auth
  state opts out of those cache keys.
- Provider place results validate provider identifiers, provider place IDs,
  place names, optional city/address text, country codes, and public-host
  credential-free provider website URLs before persistence, and the `places`
  table enforces matching
  provider-name, place-name, normalized-name, provider-place-id, country-code,
  city/address, price-level, business-status, website URL, and JSON shape
  constraints.
- Provider category labels are normalized into bounded slug-style keys with
  duplicates removed, provider photo arrays are capped, and oversized provider
  photo attribution text or unsafe attribution URIs are dropped before
  persistence.
- Provider search input included-type arrays are normalized, deduplicated, and
  capped before Google Nearby Search payloads are built.
- The `places` table enforces provider category and photo array length caps with
  database check constraints, matching the provider normalization caps. Provider
  category, photo, editorial-tag, and enrichment JSON arrays also have
  serialized-size constraints to limit direct persistence writes.
- Backend place response schemas and mobile/admin response validation apply the
  same category, photo, attribution text/URI, generated-photo URL, public
  external website URL, and nearby-related-place bounds before data reaches UI
  components or local caches.
- Backend, mobile, and admin place summary/detail schemas trim and bound
  required place names, optional detail addresses, and summary photo
  attribution text plus safe optional attribution URIs before data reaches UI
  components or local caches.
- Backend, mobile, and admin place-detail response schemas also trim,
  deduplicate where appropriate, and bound enrichment arrays such as `best_for`
  and `practical_notes` before they reach UI surfaces or caches.
- Backend, mobile, and admin place summary/detail schemas trim blank persisted
  enrichment text to null and enforce the same summary, tourist-appeal,
  practical-note, best-time, accessibility-note, and recommendation-reason
  length bounds used by AI/admin write paths.
- Backend, mobile, and admin place summary/detail schemas also trim and bound
  provider `price_level`, and the `places` table now constrains `price_level`
  plus `business_status` for direct provider-data writes.
- The `place_enrichments` table now has matching database constraints for
  summary, tourist appeal, best-time, accessibility-note, and AI-model text
  fields, so direct persistence writes cannot bypass the API/AI enrichment
  text contract.
- Google Place Details requests percent-encode provider place IDs before
  building the outbound path and use an explicit connect/read timeout.
- Google provider normalization now stores bounded and control/whitespace-normalized
  opening-hours fields plus a bounded provider payload snapshot instead of the full provider response, and
  the `places` table constrains opening-hours and raw-provider-payload JSON
  object shape plus serialized size.
- Google Places search and detail JSON responses reject unexpected redirects and
  non-JSON content types, then stream through a 1 MiB byte cap before parsing
  provider JSON, matching the existing byte-limited AI and photo proxy provider
  response paths. Nearby search treats a missing `places` field as an empty
  result set but rejects a present malformed `places` value or non-object
  array item as an invalid provider response, and object-shaped search results
  must normalize to complete external places instead of being silently skipped.
- Mobile and admin place-detail response schemas now normalize opening-hours
  payloads to the bounded `openNow` plus control/whitespace-normalized
  weekday-description shape before UI code sees provider or legacy cached data.
- Background Google provider refresh jobs cap stale-place batch size, safely
  fall back malformed queued batch limits and language codes before issuing
  provider detail requests, and drop malformed queued place IDs before async job
  execution so invalid actor payloads are bounded and redacted before logging
  instead of being retried. Background provider client close failures are also
  typed-log fail-soft, so worker cleanup errors do not retry already-committed
  paid refresh work.
- Manual and admin Google place refreshes log provider client close failures
  with a stable exception type after paid details calls, so cleanup errors
  cannot discard already-returned details before persistence.
- Provider metrics Redis labels, failure-log provider labels, and HTTP status
  labels are normalized before key construction, and aggregation ignores
  malformed or negative Redis counter values instead of failing or undercounting
  the admin quality metrics view.
  Provider call metric writes now use a single Redis script that repairs
  corrupted or negative counters and missing TTLs before incrementing expiring
  metrics.
  When configured, Google Places daily call budgets are reserved in Redis before
  paid search, details, or photo requests and fail closed if the budget cannot
  be checked or has been exhausted. The admin quality metrics response and
  dashboard show the configured daily limit and remaining reserved-call budget,
  while backend and admin response schemas reject remaining budget counts
  without a configured limit or above that limit. Provider refresh jobs stop
  scheduled batches and skip retrying single-place refreshes when that daily
  provider budget is unavailable or exhausted. Over-limit attempts are rejected
  without incrementing the reserved-call counter further, and corrupted or
  negative budget counters plus missing budget TTLs are repaired before
  reservation and before admin quality metric reads report remaining
  reserved-call budget. `scripts/validate-provider-contract.mjs` guards those
  budget, telemetry repair, response invariant, metric-label, field-mask,
  schema-bound, URL-encoding, Google Places redirect/content-type rejection,
  fail-closed malformed nearby search result parsing, streamed Google Places
  response byte caps, typed provider-refresh dispatch failure logging with
  bounded place IDs, fail-soft provider cleanup for background and service
  refreshes, and photo-proxy controls before dependency installation.
- Provider phone numbers are normalized through a shared safe phone-number
  validator before persistence/response use. Invalid persisted phone values are
  omitted from place detail responses, the `places` table has a matching phone
  format constraint, and mobile/admin response schemas reject malformed phone
  numbers before they can reach `tel:` linking. Mobile place-detail link opening
  also rechecks HTTP(S) website URLs and normalized `tel:` URLs at tap time.
- Place reports enforce description length/trimmed format and status/resolution
  timestamp consistency at the database layer. Mobile report requests trim
  descriptions, omit blank values, reject oversized descriptions before the API
  call, and cap the report input length in the place-detail screen.
- Public report writes now commit inside `PlacesService.report` after
  public-place validation and before Google-backed provider refresh dispatch,
  keeping the report route focused on HTTP rate limiting and dependency
  injection.
- Place report creation row-locks the reported place before counting open
  reports, so concurrent reports for the same place cannot both miss the
  second-report `needs_review` transition.
- Nearby discovery fetches unresolved `place_reports` counts and applies a
  bounded quality-score penalty for open reports, so a first report reduces
  ranking before the second-report moderation threshold hides the place.
- Discovery cache keys include a report-state token derived from open-report
  count and latest report create/resolve timestamps, and mobile report
  submission clears persisted discovery caches and the reported place-detail
  cache before invalidating discovery and place-detail queries after a
  successful report.
- Backend/admin report response schemas trim blank report text to null and
  bound report place names and descriptions before moderation data reaches the
  admin UI.
- Public place detail, reporting, and photo proxy flows require approved
  moderation status, matching discovery and saved-place visibility while
  keeping pending, hidden, and needs-review records available only through
  admin review.
- Account deletion now goes through `UsersService` before repository
  persistence, and removes server-side refresh token rows instead of only
  marking them revoked. Analytics events tied to the deleted user lose their
  place link, anonymous session identifier, coordinates, and metadata, so
  deleted-user behavior no longer feeds place-linked analytics or trending
  inputs. Deleted user rows reset to the non-admin `user` role, and the users
  auth-state database constraint enforces that deleted accounts
  cannot retain elevated admin role state.
- Refresh token storage enforces lowercase SHA-256 hex token hashes, expiry
  after creation, and revocation timestamps that cannot predate token creation
  at the database layer. JWT payload validation now also requires known roles,
  token issue time, issuer, expiry, and unique token IDs, and refresh/logout
  request bodies trim and bound submitted refresh tokens before hashing or
  decoding. Mobile and admin token response schemas mirror the same token
  length and whitespace bounds before sessions are cached, and mobile/admin
  clients reject corrupted legacy cached tokens before using them in
  Authorization headers or refresh requests. Mobile and admin logout requests
  parse the submitted refresh token through shared refresh-token request schemas
  before sending `/auth/logout`, so malformed tokens fail before request-body
  construction. Mobile `clearSession` clears SecureStore tokens, cached user
  data, local session caches, and React auth state before awaiting best-effort
  server logout. When a replacement session is stored, mobile clears
  previous-user session caches and publishes the new user before best-effort
  previous-token logout. If token storage fails while applying a new session,
  mobile clears local session state before rethrowing and best-effort revokes
  both the failed new refresh token and any distinct previous refresh token.
  Mobile refresh also clears tokens and emits the
  auth-expired path when a partial local session has no refresh token, so an
  orphan access token cannot keep the UI authenticated. Authenticated mobile
  requests also clear tokens and emit auth-expired when the access token is
  missing, preventing refresh-token-only partial sessions from keeping local
  session state alive, including before anonymous-retry discovery, report, or
  analytics requests continue without Authorization. Mobile/admin refresh clients parse
  `/auth/refresh` responses as the backend `TokenResponse` envelope, including
  `token_type: "bearer"` and the returned user field, before storing rotated
  tokens. They also clear local
  credentials and emit the auth-expired path when `/auth/refresh` returns a
  successful HTTP response with an invalid token envelope, preventing repeated
  reuse of stale cached tokens. If storing a valid refreshed token pair fails,
  mobile clears tokens and emits auth-expired, while admin clears the local
  admin session through the fail-soft auth-expired dispatcher before returning
  a normalized storage failure. The admin app also validates both
  stored access and refresh tokens before rendering the authenticated shell,
  clearing the stored admin access/refresh token pair for missing or invalid
  legacy values instead of showing a stale logged-in state. Admin login and
  refresh persist admin tokens through the same shared validation helper instead
  of component-local `localStorage` writes, admin login revokes the newly issued
  refresh token if that storage fails, and admin logout reads the refresh token
  through the shared client helper instead of importing raw storage keys.
  Static architecture checks reject admin token-key imports or direct
  `localStorage` token reads/writes outside that client boundary and enforce
  fail-soft admin token storage helpers. Those shared helpers fail closed when
  the browser storage object cannot be accessed or token reads throw, ignore
  removal failures, and convert unavailable storage or write failures into a
  stable `admin_storage_unavailable` client error after clearing any partial
  credentials. Admin auth-expired browser event dispatch is also fail-soft, so
  blocked event construction, dispatch, listener registration, or listener
  cleanup cannot interrupt session cleanup or stable refresh errors. Admin
  logout buttons clear the local session before awaiting server logout, share a
  pending guard so repeated taps cannot enqueue duplicate logout requests, and
  the post-cleanup browser reload is best-effort. The admin dashboard query client uses a shared
  recoverable-error-only retry helper that caps read retries at one attempt with
  capped exponential backoff for transport, timeout, rate-limit, and server
  failures, and disables automatic mutation retries so moderation writes are
  not replayed by client defaults.
- Saved collection names are canonicalized into slug identifiers at the backend
  API boundary, and the `saved_places` table enforces matching slug format and
  length constraints for direct persistence writes. Mobile saved-place response
  validation rejects non-canonical collection names, and mobile custom
  collection input is capped before form state while save/unsave requests use
  the same slug normalization before calling the backend. Saved-place list responses and repository reads are
  capped at the API boundary, with matching mobile response validation, to avoid
  unbounded saved-list payloads. Saved-place queries join public places before
  applying the response limit, so hidden, pending, or permanently closed saved
  records cannot crowd out older public saved places. Mobile discovery, place detail, and saved-list
  save/unsave controls are disabled while a save mutation is in flight to avoid
  duplicate collection writes from repeated taps, successful save/unsave
  mutations evict the user-scoped persisted saved-list cache before query
  invalidation, and save/unsave failures now surface a user-visible error
  instead of failing silently.
- Mobile saved-place route planning filters invalid or non-finite route
  coordinates before ordering stops, estimating walking/transit time, or building Google
  Maps directions URLs. Travel-time estimates also reject invalid speeds and
  negative or non-finite route buffers before rounding to whole minutes.
  Route-stop limit warnings are based on valid route stops after invalid
  coordinates are dropped, and the route action shows a clear user-facing error
  when no valid route can be built. Successful multi-stop route opens use the
  global-only `route_directions_opened` analytics event instead of place-level
  `directions_tap`.
- Mobile discovery cards, place details, and saved-place route planning now
  share one Google Maps URL builder that rejects invalid or out-of-range
  coordinates before passing URLs to the shared native URL opener, rounds URL
  coordinates to stable six-decimal precision, and caps direct multi-stop URL
  construction while preserving the final destination. The shared native URL
  opener validates URL intent, rejects credentialed, localhost,
  private-address, and malformed DNS HTTP(S) targets, checks
  `Linking.canOpenURL`, and fails soft when native URL checks or opens throw.
- Mobile distance labels now return blank for missing, non-finite, or negative
  values before rendering rounded meters or one-decimal kilometers. Mobile
  rating labels now reject missing, non-finite, non-positive, or above-5
  ratings and ignore invalid review counts before rendering provider-facing
  place cards/details. Mobile price labels now strip provider enum prefixes,
  sanitize separators, title-case values, and suppress malformed or oversized
  values before rendering place cards/details. Mobile visit-duration labels now
  reject missing, non-finite, non-integer, or outside-schema values before
  rendering consistent minute, whole-hour, or mixed hour/minute labels. Mobile
  category, tag, preference, and collection display labels now share bounded
  separator sanitization and title-casing, discovery filter/onboarding/preferences
  chip labels, plan-named smart-filter labels, schema-owned preference free-form input and accessibility note draft caps, shared button/empty-state text, discovery location subtitles,
  account inline errors, place-card ratings/facts, place-detail facts/tags/chips,
  and saved collection labels are line-bounded in their compact displays, with
  discovery/detail category-label schemas trimming,
  deduplicating, and rejecting oversized provider labels.
- Mobile discovery-card place names, summaries, practical notes,
  recommendation reasons with visible "Why recommended" labels, photo
  attributions, map marker titles/reasons,
  detail-header addresses, detail hero photo attribution, and nearby-place
  names pass through a shared bounded control/whitespace-normalizing text snippet formatter before native map,
  share, card, or detail display. Optional photo attribution links open only
  after the API schema accepts safe HTTP(S) attribution URIs.
- Discovery place cards expose bounded accessible labels and hints for the
  details link plus directions, hide, and save actions.
- Place-detail directions, save, share, custom-list add, report-submit, and
  report-open actions expose bounded place-specific accessible labels and hints
  through the shared mobile button component.
- Place-detail photo-attribution, website, phone, report-reason, collection,
  and rating controls expose explicit accessible labels and hints while
  continuing to use bounded display text.
- Saved-place route planning and collection filter tabs expose bounded
  accessible labels and hints that announce the route stop count or collection
  count.
- Account sign-in, registration, guest-mode, account-deletion, preference-save,
  and preference-deletion actions expose explicit accessible labels and hints.
- Discovery radius/category filters, current-location search, manual-location
  search, map/list toggle, and onboarding save/dismiss controls expose explicit
  accessible labels and hints.
- Manual-location, account auth, preferences, custom collection, and
  report-description text inputs expose explicit accessible labels and hints.
- Mobile discovery map rendering filters invalid result coordinates before
  passing marker data to the native map SDK and clears the selected map preview
  when filter or result changes remove that place from the current map results.
  Current-location and place markers expose bounded accessible labels and
  hints with category context for recommendations, and selected map previews
  expose link semantics with bounded accessible labels and hints before opening
  place details. A line-bounded category legend is derived from the same helper
  that assigns marker colors, with slug-normalized tourist groups for food,
  culture, nature, views/photos, hidden gems, shopping, family, rainy day,
  romantic, nightlife, and other places.
  The clustered map remounts with a rounded coordinate key when the active
  location changes, so manual city searches and current-location refreshes
  reset the native map initial region to the new area.
- The place-detail share action uses a shared native share helper that
  normalizes, blank-checks, and length-bounds messages before opening the
  share sheet, distinguishes dismissed sheets from completed shares, and fails
  soft when native sharing throws. Dependency-free checks keep directions-link
  inclusion and completed-share-only analytics wired.
- Analytics and discovery anonymous session identifiers are trimmed, length
  bounded, restricted to safe identifier characters, and analytics persistence
  enforces the same identifier constraint. The mobile analytics client now
  trims valid stored anonymous session ids and regenerates invalid legacy values
  before sending events, validates generated anonymous session ids before
  persisting them, and drops the local session id instead of throwing when local
  storage or UUID generation fails; analytics storage uses the same shared
  fail-soft local-storage helpers as mobile cache paths. The mobile analytics client also rounds valid
  place-linked event coordinates, drops coordinates from global-only events, and
  normalizes metadata to the backend key, depth, array, string, JSON-size, and
  JSON-compatible value bounds before sending. The backend analytics request
  schema also rounds accepted place-linked event coordinates before service or
  repository code can use them and rejects coordinates on global-only events. Location
  permission grant/denial analytics events are recorded without coordinates,
  native location-unavailable failures use a separate global-only
  `location_unavailable` event instead of being mislabeled as permission denial,
  and preference-onboarding completion/dismissal events are recorded with
  bounded summary metadata. Discovery success analytics include the response
  stale status and dedupe stale/non-stale responses separately, while discovery
  failure analytics dedupe with the same preference-aware discovery signature
  used by query and cache keys. Analytics
  event ingestion applies an actor-wide per-minute cap before the event/place
  cap, and rate-limit Redis keys hash actor and place identity values so raw
  user IDs, anonymous session IDs, and place IDs are not written to limiter keys.
  Analytics event persistence also constrains latitude/longitude ranges,
  requires global-only event coordinates to stay null, and requires metadata to
  remain a bounded JSON object while preserving account-deletion anonymization.
  The mobile place-detail screen caps time-spent seconds at the
  backend implicit-affinity weight ceiling before sending `duration_seconds`
  metadata. The mobile root layout bridges NetInfo connectivity into TanStack
  Query's online manager through the shared fail-soft network helper, so query
  retry/resume behavior uses React Native network state across discovery, place
  details, saved places, and preferences.
  Mobile query defaults use a shared recoverable-error-only helper that caps
  read retries at two attempts with capped exponential backoff for transport,
  timeout, rate-limit, and server failures; discovery queries use the same
  helper, while mutations do not auto-retry write requests.
  Personalization SQL length-checks `duration_seconds` metadata before
  casting it for time-spent affinity scoring and length-checks/range-checks
  `rating` metadata before converting 4-5 star ratings into positive category
  affinity and 1-2 star ratings into negative category affinity. Global-only analytics
  events drop `place_id` and coordinate values in the mobile client before
  submission and reject remaining `place_id` or coordinate values at the API and
  DB boundaries, while place-linked analytics events require valid place IDs
  before mobile submission and at the API/DB boundaries. Place-linked analytics
  events, implicit personalization affinities, and computed trending scores now
  count only approved places that are not permanently closed.
  Authenticated admin analytics traffic is dropped inside `AnalyticsService`
  before public-place validation or persistence so internal review activity does
  not feed product analytics, personalization, or trending. Recent duplicate
  ranking-influencing place events from the same actor/place/event are
  suppressed before persistence, reducing repeated-tap or scripted interaction
  noise before implicit personalization and the trending job consume the events;
  authenticated and anonymous duplicate lookups are backed by compound event
  indexes.
  Trending scores only count high-intent positive events (`save`,
  `directions_tap`, `open_details`, `share`, and `rating_submitted` values from
  4 to 5), and the trending job clears existing scores for places that no
  longer have recent high-intent public activity. Analytics event persistence
  now goes through `AnalyticsService`, keeping public-place checks and commits
  out of the route handler.
- Language codes for preferences, discovery requests, provider search inputs,
  and admin provider refreshes now share one normalized language-tag validator;
  stored preferences enforce the same format at the database layer, and mobile
  response validation rejects malformed language codes. Preference JSON fields
  also enforce array/object shapes and API-supported array lengths at the
  database layer. Stored preference JSON fields also have serialized-size
  constraints to limit direct persistence writes. Backend preference response
  validation applies the same normalization and bounds as preference updates
  before values reach clients.
- Mobile preference response and update schemas now trim, deduplicate, and bound
  free-form preference lists, normalize language tags, normalize accessibility
  notes, reject duplicate accessibility keys after trimming, and parse the
  outbound update payload before sending it to the backend. The mobile
  preferences form caps free-form food, avoid, and accessibility note inputs
  using the same schema-owned bounds before submission, and trims,
  item-bounds, deduplicates, and count-bounds comma-list food and avoid draft
  values and caps accessibility note draft values before storing form state. Preference onboarding and the preferences screen use the schema-owned full travel-style interest
  list, so the UI exposes every interest accepted at the API boundary.
  Successful preference updates clear persisted discovery caches before
  discovery query invalidation, so recoverable local fallbacks cannot restore
  results ranked against pre-update preferences.
  Discovery ranking uses stored travel pace as a soft visit-duration boost and
  explanation signal, while food restrictions remain conservative boosts and
  explanation signals only when place metadata explicitly carries supported
  dietary labels; unknown places are not filtered out.
- Mobile and admin typechecks were attempted and failed because dependencies are
  not installed: `tsc` is unavailable in each app's `node_modules`.
- Mobile and admin lint/format checks were attempted and failed because
  `eslint` and `prettier` are unavailable in each app's `node_modules`.
- Frontend lockfile generation was retried through `npm.cmd` to bypass the
  PowerShell `npm.ps1` execution-policy block. Online resolution fails with
  registry `EACCES` socket restrictions on scoped package metadata such as
  `@sentry/react`, and offline resolution fails with `ENOTCACHED` for uncached
  package metadata, so committed `package-lock.json` files still require
  registry access outside this workspace.
- Backend `ruff` and `mypy` were attempted and failed because those packages are
  not installed.
- Backend `pytest` was attempted and failed because `pytest` is not installed.
- `node scripts/validate-mobile-release-config.mjs` now passes against the
  committed Expo config shape. A real Expo/EAS project must still be provisioned
  and matched to the committed project UUID before production release.
- Targeted backend tests for saved collection canonicalization and approved-place
  filtering before saved-list limits were added but cannot run in this workspace
  because `pytest` is not installed.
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
  provider website URL including credential and private-host rejection, and provider JSON shape
  constraints were added but
  cannot run in this workspace because `pytest` is not installed.
- Targeted backend tests for provider photo resource-name validation, media URL
  construction, media type validation, and proxy byte-limit checks were added
  but cannot run in this workspace because `pytest` is not installed.
- Targeted backend tests for provider category, photo-count, attribution text,
  and attribution URI bounds were added but cannot run in this workspace
  because `pytest` is not installed.
- Targeted backend tests for provider search included-type bounds were added
  but cannot run in this workspace because `pytest` is not installed.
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
  Google-owned redirect target validation, rate-limit-before-lookup ordering,
  and Redis-unavailable fail-closed behavior were added but cannot run in this
  workspace because `pytest` is not installed.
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
  including credential and private-host rejection were added but cannot run in this workspace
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
- Targeted backend/mobile/admin tests for provider phone-number validation were
  added but cannot run in this workspace because `pytest`, `jest`, and `vitest`
  are unavailable.
- Targeted mobile tests for auth registration, place-detail cache policy,
  timestamped auth-user/place-detail/saved-place/discovery cache freshness,
  local-cache JSON size guards, safe local-storage helper usage, stale
  auth-bootstrap invalidation, discovery cache schema, and privacy cleanup were
  attempted and failed because `jest` is unavailable in `node_modules`.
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
- Targeted mobile/admin API client and session tests, including malformed API
  base URL coverage, fail-soft admin token storage object/read/write/remove
  failures, fail-soft mobile SecureStore token read/write/delete failures, and
  auth-expired listener isolation plus fail-soft admin auth-expired event
  dispatch/subscription plus immediate local admin logout cleanup, fail-soft
  admin logout reloads, and fail-soft mobile
  network subscriptions, were attempted and failed because `jest` and `vitest`
  are unavailable in `node_modules`.

## Remaining Release Gates

- Generate and commit backend pip lockfiles (`backend/requirements.lock`,
  `backend/requirements-dev.lock`) and frontend `package-lock.json` files
  (`mobile/package-lock.json`, `admin/package-lock.json`) after registry access
  is available.
- Install backend and frontend dependencies, then run the full CI-equivalent
  checks: backend `ruff`, `mypy`, `pytest`, Alembic migration check; mobile/admin
  lint, typecheck, tests, and builds.
- Run `docker compose up --build` against real local secrets and verify
  migrations, backend readiness, worker, scheduler, and admin.
- Smoke test discovery with a real Google Places key and a launch-city location,
  including `node scripts/smoke-production-release.mjs` against the deployed API.
- Smoke test AI enrichment with a real OpenAI key and admin review, including
  `places-admin smoke-ai --confirm-paid-call`.
- Bind the Expo app to a real EAS project and verify preview/production builds
  and update channels.
- Provision staging and production infrastructure: managed PostGIS, Redis TLS,
  HTTPS ingress, secrets manager, Sentry, OpenTelemetry collector, backups,
  provider quotas, budget alerts, optional backend provider-call budgets, and
  rollback procedure.

## Completion Decision

The repository contains production-oriented application code for the planned
product, but the product is not fully production released from this workspace.
The remaining gates require external services, real secrets, dependency
installation, CI execution, EAS setup, and staging/production infrastructure.
