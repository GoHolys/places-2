# Privacy And Security

## Location

- Mobile asks for foreground location only when nearby discovery is requested.
- Manual location search is available through device geocoding if permission is denied.
- Nearby discovery coordinates are rounded to 5 decimals by the mobile request
  schema, backend request schema, and provider search-input contract before
  provider/database/cache work.
- Persisted mobile discovery fallback caches store only a coarse three-decimal
  location key for cache matching, not raw live latitude/longitude.
- Place-linked analytics coordinates are rounded by the mobile client before
  transmission, normalized again by the backend request schema, and rounded
  before persistence. Global-only analytics events drop and reject coordinates.
- Location permission grant/denial analytics events do not include coordinates.
- Analytics metadata is normalized to bounded JSON-compatible keys, depth, arrays, string
  values, and total serialized size before persistence.
- Precise live location history is not stored by default.

## Authentication

- Email/password accounts use Argon2id hashing.
- Guest mode creates real persisted guest users.
- JWT access and refresh tokens are issued by the backend.
- Refresh tokens are stored server-side as SHA-256 hashes and rotated on refresh;
  active refresh-token rows are row-locked during rotation.
- Reuse of a revoked refresh token revokes the user's remaining active refresh tokens.
- Mobile and admin clients share one in-flight refresh request across parallel `401`
  responses, so normal request bursts do not accidentally reuse a rotated refresh token.
- Mobile and admin refresh clients parse the backend `TokenResponse` envelope,
  including `token_type: "bearer"` and the returned user field, before storing
  rotated tokens.
- Mobile stores tokens in Expo SecureStore.
- Mobile stores the last validated non-sensitive user profile in MMKV so the app can open
  with cached discovery, details, and saved places during recoverable network, timeout,
  rate-limit, and server startup failures. Local client validation errors do not use the
  cached profile. This cached profile is cleared on logout, authentication expiry, account
  deletion, and user switches.
- User-scoped mobile discovery, preference-prompt, and saved-place cache keys
  are built only from normalized UUID user identifiers; malformed local auth
  state opts out of those cache keys instead of creating arbitrary local keys.
- Account deletion removes saved places, preferences, and server-side refresh tokens, clears
  user PII, resets elevated role state, and anonymizes analytics/report/audit references.
  Analytics events tied to the deleted user also lose their anonymous session identifier,
  place link, coordinates, and metadata.
- Anonymous and anonymized analytics events are deleted after `ANALYTICS_EVENT_RETENTION_DAYS`.

## API Protection

- Pydantic validates backend request/response contracts.
- Zod validates mobile/admin API boundaries.
- Backend, mobile, admin, database, and release configuration HTTP URL
  boundaries reject embedded credentials and `@`-contaminated values in
  operational API URLs, avatar URLs, provider website URLs, and place/photo
  links. External avatar, provider website, and photo attribution links also
  reject localhost/private hosts and malformed DNS hosts, while generated API
  photo proxy URLs remain valid for local/test API hosts.
- Backend API responses add no-sniff, frame-denial, referrer, permissions-policy,
  production HSTS/CSP, and no-store headers for every response except the UUID
  place-photo proxy route.
- Backend error handlers return bounded public error envelopes and valid HTTP
  error statuses for validation, framework HTTP, application, and unhandled
  server errors; unhandled exceptions are also captured to Sentry.
- Backend write-path request bodies are capped before route parsing to limit
  oversized JSON payloads, and disconnected partial bodies are rejected before
  route parsing.
- Place photo proxy requests only serve persisted provider photo names for visible places and
  reject non-bitmap provider content types before streaming responses.
- Redis-backed rate limiting protects API routes, with tighter route-level
  throttles for login, registration, guest-session creation, reports, and high-volume events.
- Global request limiter keys hash validated client IP identifiers before Redis
  reservation and limiter-unavailable logging.
- Auth, report, and analytics event routes use fail-closed throttles when Redis
  cannot enforce their per-actor limits, protecting authentication, moderation,
  persistence, and trending inputs during limiter outages.
- Saved-place, preference, admin, provider-refresh, and account-deletion mutations use
  fail-closed per-user write limits before data-changing work begins.
- `X-Forwarded-For` is ignored by default for rate-limit and audit IPs. Enable
  `TRUST_FORWARDED_FOR=true` only behind an ingress/proxy that overwrites client-supplied
  forwarding headers. Direct and trusted forwarded client identifiers must be valid IP
  literals before they are used for rate-limit keys or audit log IPs.
- Admin endpoints require `role = admin`.
- Admin actions create audit log rows.
- The packaged admin dashboard is served with CSP, frame, content-type,
  referrer, permissions-policy, and production HSTS headers from Nginx.

## Secrets

Secrets must be injected through environment variables or a managed secret store. No runtime
secret values are committed. Production JWT secrets must be random, at least 32 characters,
and whitespace-free. Production provider keys must be real, whitespace-free values rather
than placeholder/test strings.
