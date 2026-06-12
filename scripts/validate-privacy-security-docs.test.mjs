import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  validatePrivacySecurityDocs,
  validatePrivacySecurityDocsText
} from "./validate-privacy-security-docs.mjs";

test("accepts complete privacy and security documentation", () => {
  assert.deepEqual(validatePrivacySecurityDocsText(validPrivacySecurityDocs()), []);
});

test("rejects missing headings and location privacy policy", () => {
  const text = validPrivacySecurityDocs()
    .replace("## Location\n", "")
    .replace("foreground location only", "location")
    .replace("Precise live location history is not stored by default", "Location history policy exists");

  assert.deepEqual(validatePrivacySecurityDocsText(text), [
    "privacy security docs must include ## Location.",
    'privacy security docs must mention "foreground location only".',
    'privacy security docs must mention "Precise live location history is not stored by default".',
    "privacy security docs must keep location minimization, rounding, and no-live-history policy in the Location section."
  ]);
});

test("rejects weakened authentication and retention policy", () => {
  const text = validPrivacySecurityDocs()
    .replace("Argon2id", "strong hashing")
    .replace("Expo SecureStore", "secure storage")
    .replace("ANALYTICS_EVENT_RETENTION_DAYS", "retention setting");

  assert.deepEqual(validatePrivacySecurityDocsText(text), [
    'privacy security docs must mention "Argon2id".',
    'privacy security docs must mention "Expo SecureStore".',
    'privacy security docs must mention "ANALYTICS_EVENT_RETENTION_DAYS".',
    "privacy security docs must keep password hashing, secure token storage, account deletion, and retention policy in the Authentication section."
  ]);
});

test("rejects weakened API protection policy", () => {
  const text = validPrivacySecurityDocs()
    .replace("Redis-backed rate limiting", "rate limiting")
    .replace("Admin actions create audit log rows", "Admin changes are logged");

  assert.deepEqual(validatePrivacySecurityDocsText(text), [
    'privacy security docs must mention "Redis-backed rate limiting".',
    'privacy security docs must mention "Admin actions create audit log rows".',
    "privacy security docs must keep API validation, rate limiting, and admin audit policy in the API Protection section."
  ]);
});

test("rejects weakened secret policy", () => {
  const text = validPrivacySecurityDocs()
    .replace("managed secret store", "secure store")
    .replace("Production provider keys must be real", "Provider keys must exist");

  assert.deepEqual(validatePrivacySecurityDocsText(text), [
    'privacy security docs must mention "managed secret store".',
    'privacy security docs must mention "Production provider keys must be real".',
    "privacy security docs must keep managed secret-store and production secret requirements in the Secrets section."
  ]);
});

test("validates privacy and security docs from a root directory", () => {
  const root = mkdtempSync(join(tmpdir(), "places-privacy-security-docs-"));
  mkdirSync(join(root, "docs"), { recursive: true });
  writeFileSync(join(root, "docs", "privacy-security.md"), validPrivacySecurityDocs());

  assert.deepEqual(validatePrivacySecurityDocs({ root }), []);
});

function validPrivacySecurityDocs() {
  return `# Privacy And Security

## Location

- Mobile asks for foreground location only when nearby discovery is requested.
- Manual location search is available when permission is denied.
- Nearby discovery coordinates are rounded to 5 decimals before provider/database/cache work.
- Location permission grant/denial analytics events do not include coordinates.
- Precise live location history is not stored by default.

## Authentication

- Email/password accounts use Argon2id hashing.
- Guest mode creates real persisted guest users.
- JWT access and refresh tokens are issued by the backend.
- Refresh tokens are stored server-side as SHA-256 hashes and rotated on refresh.
- Reuse of a revoked refresh token revokes the user's remaining active refresh tokens.
- Mobile stores tokens in Expo SecureStore.
- Mobile stores the last validated non-sensitive user profile in MMKV.
- Account deletion removes saved places, preferences, and server-side refresh tokens, clears user PII, resets elevated role state, and anonymizes analytics/report/audit references.
- Analytics events tied to the deleted user lose their anonymous session identifier.
- Anonymous and anonymized analytics events are deleted after ANALYTICS_EVENT_RETENTION_DAYS.

## API Protection

- Pydantic validates backend request/response contracts.
- Zod validates mobile/admin API boundaries.
- URL boundaries reject embedded credentials and \`@\`-contaminated values.
- Backend API responses include production HSTS/CSP headers.
- Backend error handlers return bounded public error envelopes.
- Backend write-path request bodies are capped before route parsing.
- Place photo proxy requests only serve persisted provider photo names.
- Redis-backed rate limiting protects API routes.
- Auth and analytics routes use fail-closed throttles.
- Mutations use fail-closed per-user write limits.
- \`X-Forwarded-For\` is ignored by default.
- Enable \`TRUST_FORWARDED_FOR=true\` only behind trusted ingress.
- Admin endpoints require \`role = admin\`.
- Admin actions create audit log rows.

## Secrets

Secrets must be injected through environment variables or a managed secret store.
No runtime secret values are committed.
Production JWT secrets must be random.
Production provider keys must be real.
`;
}
