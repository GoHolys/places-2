#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REQUIRED_HEADINGS = [
  "# Privacy And Security",
  "## Location",
  "## Authentication",
  "## API Protection",
  "## Secrets"
];

const REQUIRED_PHRASES = [
  "foreground location only",
  "Manual location search",
  "rounded to 5 decimals",
  "Location permission grant/denial analytics events do not include coordinates",
  "Precise live location history is not stored by default",
  "Argon2id",
  "Guest mode creates real persisted guest users",
  "JWT access and refresh tokens",
  "server-side as SHA-256 hashes and rotated",
  "revoked refresh token revokes the user's remaining active refresh tokens",
  "Expo SecureStore",
  "MMKV",
  "Account deletion removes saved places",
  "anonymizes analytics/report/audit references",
  "lose their anonymous session identifier",
  "ANALYTICS_EVENT_RETENTION_DAYS",
  "Pydantic validates backend request/response contracts",
  "Zod validates mobile/admin API boundaries",
  "reject embedded credentials",
  "`@`-contaminated values",
  "production HSTS/CSP",
  "bounded public error envelopes",
  "write-path request bodies are capped",
  "Place photo proxy requests only serve persisted provider photo names",
  "Redis-backed rate limiting",
  "fail-closed throttles",
  "fail-closed per-user write limits",
  "`X-Forwarded-For` is ignored by default",
  "`TRUST_FORWARDED_FOR=true`",
  "Admin endpoints require `role = admin`",
  "Admin actions create audit log rows",
  "managed secret store",
  "No runtime secret values are committed",
  "Production JWT secrets must be random",
  "Production provider keys must be real"
];

if (isMainModule(import.meta.url)) {
  const errors = validatePrivacySecurityDocs({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`privacy_security_docs_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("privacy_security_docs_ok");
}

export function validatePrivacySecurityDocs({ root }) {
  const privacyPath = resolve(root, "docs", "privacy-security.md");
  if (!existsSync(privacyPath)) {
    return ["docs/privacy-security.md is required."];
  }

  return validatePrivacySecurityDocsText(readFileSync(privacyPath, "utf8"));
}

export function validatePrivacySecurityDocsText(text) {
  const errors = [];
  const normalizedText = normalizeWhitespace(text);

  for (const heading of REQUIRED_HEADINGS) {
    if (!text.includes(heading)) {
      errors.push(`privacy security docs must include ${heading}.`);
    }
  }

  for (const phrase of REQUIRED_PHRASES) {
    if (!normalizedText.includes(phrase)) {
      errors.push(`privacy security docs must mention "${phrase}".`);
    }
  }

  const locationSection = normalizeWhitespace(extractSection(text, "## Location"));
  if (
    !locationSection.includes("foreground location only") ||
    !locationSection.includes("rounded to 5 decimals") ||
    !locationSection.includes("Precise live location history is not stored by default")
  ) {
    errors.push("privacy security docs must keep location minimization, rounding, and no-live-history policy in the Location section.");
  }

  const authenticationSection = normalizeWhitespace(extractSection(text, "## Authentication"));
  if (
    !authenticationSection.includes("Argon2id") ||
    !authenticationSection.includes("Expo SecureStore") ||
    !authenticationSection.includes("Account deletion removes saved places") ||
    !authenticationSection.includes("ANALYTICS_EVENT_RETENTION_DAYS")
  ) {
    errors.push("privacy security docs must keep password hashing, secure token storage, account deletion, and retention policy in the Authentication section.");
  }

  const apiSection = normalizeWhitespace(extractSection(text, "## API Protection"));
  if (
    !apiSection.includes("Pydantic validates backend request/response contracts") ||
    !apiSection.includes("Zod validates mobile/admin API boundaries") ||
    !apiSection.includes("Redis-backed rate limiting") ||
    !apiSection.includes("Admin actions create audit log rows")
  ) {
    errors.push("privacy security docs must keep API validation, rate limiting, and admin audit policy in the API Protection section.");
  }

  const secretsSection = normalizeWhitespace(extractSection(text, "## Secrets"));
  if (
    !secretsSection.includes("managed secret store") ||
    !secretsSection.includes("No runtime secret values are committed") ||
    !secretsSection.includes("Production JWT secrets must be random") ||
    !secretsSection.includes("Production provider keys must be real")
  ) {
    errors.push("privacy security docs must keep managed secret-store and production secret requirements in the Secrets section.");
  }

  return errors;
}

function extractSection(text, heading) {
  const start = text.indexOf(heading);
  if (start < 0) {
    return "";
  }
  const rest = text.slice(start + heading.length);
  const nextHeading = rest.search(/\n##\s+/);
  return nextHeading < 0 ? rest : rest.slice(0, nextHeading);
}

function normalizeWhitespace(text) {
  return text.replace(/\s+/g, " ");
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
