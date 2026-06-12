# Architecture

## Runtime Components

- Mobile app: Expo Router, React Native, TypeScript, TanStack Query, Zustand, Zod,
  SecureStore, MMKV, location/geocoding, maps, offline caches.
- Backend API: FastAPI, SQLAlchemy 2 async, PostgreSQL/PostGIS, Redis, Alembic,
  JWT auth, rate limiting, Sentry/OpenTelemetry hooks.
- Admin dashboard: React, TypeScript, Tailwind, TanStack Router, TanStack Query, Zod.
- Workers: Dramatiq Redis actors for provider refresh, AI enrichment, trending
  computation, and analytics cleanup.
- Scheduler: lightweight recurring process that enqueues trending, provider
  refresh, and analytics cleanup jobs.

## Data Flow

1. Mobile requests foreground location permission or geocodes a manual city/address.
2. Mobile calls `POST /discovery/nearby`.
3. Backend loads persisted nearby places from PostGIS.
4. If coverage is weak, backend calls Google Places, normalizes results, and upserts into `places`.
5. Deterministic ranking scores candidates and emits explainable recommendation reasons.
6. Mobile caches discovery, saved places, place details, and the last validated
   non-sensitive user profile for poor network conditions.
7. User actions are recorded through `POST /events/place`.
8. Admin reviews reports and enrichment through `/admin/*` endpoints.

## Provider Policy

Production place data comes from real providers or the internal curated layer
persisted in PostgreSQL. The backend does not include a fake provider or
hardcoded production place lists.

## AI Policy

AI enrichment is generated only from retrieved provider/internal facts. The
OpenAI response must satisfy the JSON schema in `ai_enrichment_service.py`, then
Pydantic validation before persistence. If `OPENAI_API_KEY` is not configured,
the backend skips enrichment jobs and the core discovery product continues from
provider facts, admin-reviewed content, deterministic ranking, and existing
persisted enrichments.
