#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REQUIRED_HEADINGS = [
  "# Verification",
  "## Available Local Verification",
  "## Blocked In This Environment",
  "## Required Before Production Release"
];

const REQUIRED_COMMANDS = [
  "node scripts/validate-verification-docs.mjs",
  "node scripts/validate-source-artifacts.mjs",
  "docker compose --env-file .env.example config",
  "node scripts/smoke-production-release.mjs --help",
  "node --test scripts/smoke-production-release.test.mjs",
  "node --test scripts/validate-frontend-lockfiles.test.mjs",
  "node scripts/validate-frontend-lockfiles.mjs",
  "node --test scripts/validate-backend-lockfiles.test.mjs",
  "node scripts/validate-backend-lockfiles.mjs",
  "node scripts/validate-mobile-release-config.mjs",
  "node --test scripts/run-release-gates.test.mjs",
  "node scripts/run-release-gates.mjs",
  "node scripts/run-release-gates.mjs --skip-lockfiles",
  "node scripts/validate-architecture-docs.mjs",
  "node scripts/validate-privacy-security-docs.mjs",
  "node scripts/validate-production-readiness-audit.mjs",
  "node scripts/validate-ci-workflow.mjs",
  "node scripts/validate-release-gate-coverage.mjs",
  "places-admin smoke-ai --confirm-paid-call"
];

const REQUIRED_PHRASES = [
  "`node --test scripts/*.test.mjs` passing 537 tests",
  "python_ast_ok files=113",
  "compileall backend/app backend/tests backend/migrations",
  "source_artifacts_ok",
  "origin-only frontend API base URL examples/defaults",
  "backend staging/production `API_BASE_URL` must be origin-only",
  "smoke API base URL must be an origin-only",
  "admin Docker build-time API URL validation",
  "release_gates_ok count=47",
  "Production release runs use the default",
  "strict mode and must not pass",
  "CI workflow validation rejects `--skip-lockfiles`",
  "CI workflow validation enforces backend/frontend quality and build gates",
  "CI workflow validation enforces pull_request and pushes to main",
  "backend/requirements.lock",
  "backend/requirements-dev.lock",
  "mobile/package-lock.json",
  "admin/package-lock.json",
  "registry access",
  "`pytest` is not installed",
  "jest` is unavailable",
  "vitest` are unavailable",
  "real EAS project",
  "expo.updates.url",
  "expo.extra.eas.projectId",
  "init: true",
  "pids_limit: 256",
  "real Google Places",
  "real OpenAI credentials",
  "Sentry",
  "OpenTelemetry",
  "backups",
  "provider quotas"
];

if (isMainModule(import.meta.url)) {
  const errors = validateVerificationDocs({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`verification_docs_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("verification_docs_ok");
}

export function validateVerificationDocs({ root }) {
  const verificationPath = resolve(root, "docs", "verification.md");
  if (!existsSync(verificationPath)) {
    return ["docs/verification.md is required."];
  }

  return validateVerificationDocsText(readFileSync(verificationPath, "utf8"));
}

export function validateVerificationDocsText(text) {
  const errors = [];

  for (const heading of REQUIRED_HEADINGS) {
    if (!text.includes(heading)) {
      errors.push(`verification docs must include ${heading}.`);
    }
  }

  for (const command of REQUIRED_COMMANDS) {
    if (!hasCommand(text, command)) {
      errors.push(`verification docs must include \`${command}\`.`);
    }
  }

  for (const phrase of REQUIRED_PHRASES) {
    if (!text.includes(phrase)) {
      errors.push(`verification docs must mention "${phrase}".`);
    }
  }

  const blockedSection = extractSection(text, "## Blocked In This Environment");
  if (
    !blockedSection.includes("backend/requirements.lock") ||
    !blockedSection.includes("mobile/package-lock.json") ||
    !/`?pytest`? is not installed\b/i.test(blockedSection)
  ) {
    errors.push("verification docs must keep lockfile and pytest blockers in the blocked-environment section.");
  }
  const releaseSection = extractSection(text, "## Required Before Production Release");
  if (
    !releaseSection.includes("real EAS project") ||
    !releaseSection.includes("real Google Places") ||
    !releaseSection.includes("real OpenAI credentials")
  ) {
    errors.push("verification docs must keep EAS, Google Places, and OpenAI release requirements in the production-release section.");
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

function hasCommand(text, command) {
  const escaped = escapeRegExp(command);
  const standaloneLine = new RegExp(`(^|\\r?\\n)\\s*${escaped}\\s*(\\r?\\n|$)`);
  const inlineCode = new RegExp(`\`${escaped}\``);
  return standaloneLine.test(text) || inlineCode.test(text);
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
