#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REQUIRED_HEADINGS = [
  "# Production Release Runbook",
  "## Release Inputs",
  "## Pre-Release Verification",
  "## Deployment Sequence",
  "## Smoke Tests",
  "## Rollback Procedure",
  "## Post-Release Monitoring",
  "## Evidence To Archive"
];

const REQUIRED_COMMANDS = [
  "node scripts/validate-backend-lockfiles.mjs",
  "node scripts/validate-frontend-lockfiles.mjs",
  "node scripts/validate-ignore-policy.mjs",
  "node scripts/validate-architecture-docs.mjs",
  "node scripts/validate-privacy-security-docs.mjs",
  "node scripts/validate-readme.mjs",
  "node scripts/validate-deployment-docs.mjs",
  "node scripts/validate-verification-docs.mjs",
  "node scripts/validate-production-readiness-audit.mjs",
  "node scripts/validate-dependabot-config.mjs",
  "node scripts/validate-codeql-workflow.mjs",
  "node scripts/validate-ci-workflow.mjs",
  "node scripts/validate-release-runbook.mjs",
  "node scripts/validate-release-gate-coverage.mjs",
  "node scripts/validate-pr-template.mjs",
  "node scripts/validate-backend-readiness.mjs",
  "node scripts/validate-backend-worker-scheduler.mjs",
  "node scripts/validate-backend-migration-schema.mjs",
  "node scripts/validate-api-contract.mjs",
  "node scripts/validate-discovery-ranking-contract.mjs",
  "node scripts/validate-itinerary-contract.mjs",
  "node scripts/validate-mobile-ui-formatters.mjs",
  "node scripts/validate-admin-ui-schemas.mjs",
  "node scripts/validate-backend-authz-contract.mjs",
  "node scripts/validate-backend-rate-limit-contract.mjs",
  "node scripts/validate-backend-request-limits.mjs",
  "node scripts/validate-backend-route-responses.mjs",
  "node scripts/validate-backend-schema-contract.mjs",
  "node scripts/validate-zod-strict-schemas.mjs",
  "node scripts/validate-backend-security-headers.mjs",
  "node scripts/validate-backend-release-config.mjs",
  "node scripts/validate-compose-runtime.mjs",
  "node scripts/validate-observability-contract.mjs",
  "node scripts/validate-analytics-contract.mjs",
  "node scripts/validate-privacy-contract.mjs",
  "node scripts/validate-preferences-contract.mjs",
  "node scripts/validate-ai-contract.mjs",
  "node scripts/validate-provider-contract.mjs",
  "node scripts/validate-place-report-contract.mjs",
  "node scripts/validate-secret-hygiene.mjs",
  "node scripts/validate-env-contract.mjs",
  "node scripts/validate-dockerfiles.mjs",
  "node scripts/validate-docker-contexts.mjs",
  "node scripts/validate-compose-security.mjs",
  "node scripts/validate-admin-nginx-config.mjs",
  "node scripts/validate-mobile-release-config.mjs",
  "node scripts/validate-static-architecture.mjs",
  "node scripts/run-release-gates.mjs",
  "node scripts/smoke-production-release.mjs",
  "SMOKE_LATITUDE",
  "SMOKE_LONGITUDE",
  "SMOKE_MIN_RESULTS",
  "SMOKE_REQUIRE_PROVIDER_REFRESH",
  "places-admin smoke-ai --confirm-paid-call",
  "alembic upgrade head",
  "ruff format --check .",
  "ruff check .",
  "mypy app",
  "python -m compileall app tests migrations",
  "pytest",
  "npm run format:check",
  "npm run lint",
  "npm run typecheck",
  "npm test",
  "npm run build"
];

const REQUIRED_TERMS = [
  "approval owner",
  "database backup",
  "rollback owner",
  "EAS update channel",
  "Frontend API origin",
  "Sentry",
  "OpenTelemetry",
  "provider quotas",
  "Google Places",
  "invalid-UTF-8 JSON",
  "Do not pass `--skip-lockfiles` during release approval"
];

if (isMainModule(import.meta.url)) {
  const errors = validateReleaseRunbook({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`release_runbook_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("release_runbook_ok");
}

export function validateReleaseRunbook({ root }) {
  const runbookPath = resolve(root, "docs", "runbooks", "production-release.md");
  if (!existsSync(runbookPath)) {
    return ["docs/runbooks/production-release.md is required."];
  }

  return validateReleaseRunbookText(readFileSync(runbookPath, "utf8"));
}

export function validateReleaseRunbookText(text) {
  const errors = [];

  for (const heading of REQUIRED_HEADINGS) {
    if (!text.includes(heading)) {
      errors.push(`production release runbook must include ${heading}.`);
    }
  }

  for (const command of REQUIRED_COMMANDS) {
    if (!hasRequiredCommand(text, command)) {
      errors.push(`production release runbook must include \`${command}\`.`);
    }
  }

  const normalizedText = text.toLowerCase();
  for (const term of REQUIRED_TERMS) {
    if (!normalizedText.includes(term.toLowerCase())) {
      errors.push(`production release runbook must mention ${term}.`);
    }
  }

  if (!/\brestore\b[\s\S]*\bdatabase backup\b/i.test(text)) {
    errors.push("production release runbook must describe database backup restore during rollback.");
  }
  if (!/\bmobile\b[\s\S]*\bEAS update channel\b/i.test(text)) {
    errors.push("production release runbook must describe mobile EAS update channel handling.");
  }
  if (!/\blaunch[- ]cit(?:y|ies)\b[\s\S]*\bSMOKE_LATITUDE\b[\s\S]*\bSMOKE_LONGITUDE\b/i.test(text)) {
    errors.push("production release runbook must tie launch-city smoke tests to explicit coordinates.");
  }
  if (!hasTermsNear(text, "SMOKE_MIN_RESULTS", ["approved", "minimum", "threshold", "result"])) {
    errors.push("production release runbook must set an approved launch-city minimum discovery result threshold.");
  }
  if (!hasTermsNear(text, "SMOKE_REQUIRE_PROVIDER_REFRESH", ["provider-backed", "Google Places", "empty", "reset"])) {
    errors.push("production release runbook must require provider-backed launch-city smoke evidence when data is empty or freshly reset.");
  }
  if (!/\branking scores?\b[\s\S]{0,240}\brecommendation reasons?\b/i.test(text)) {
    errors.push("production release runbook must make missing discovery ranking scores and recommendation reasons release-blocking.");
  }
  if (!/\bEvidence To Archive\b[\s\S]*\blaunch[- ]cit(?:y|ies)\b[\s\S]*\bquality\b/i.test(text)) {
    errors.push("production release runbook must archive launch-city quality-review evidence.");
  }

  return errors;
}

function hasTermsNear(text, requiredTerm, relatedTerms) {
  if (!text.includes(requiredTerm)) {
    return false;
  }
  return relatedTerms.some((term) => {
    const before = new RegExp(`${escapeRegExp(term)}[\\s\\S]{0,240}${escapeRegExp(requiredTerm)}`, "i");
    const after = new RegExp(`${escapeRegExp(requiredTerm)}[\\s\\S]{0,240}${escapeRegExp(term)}`, "i");
    return before.test(text) || after.test(text);
  });
}

function hasRequiredCommand(text, command) {
  if (!requiresExactCommandLine(command)) {
    return text.includes(command);
  }
  return hasCommand(text, command);
}

function requiresExactCommandLine(command) {
  return (
    /^node (?:--test )?scripts\/.+\.mjs$/.test(command) ||
    /^ruff (?:format --check \.|check \.)$/.test(command) ||
    command === "mypy app" ||
    command === "python -m compileall app tests migrations" ||
    command === "alembic upgrade head" ||
    command === "pytest" ||
    /^npm(?:\.cmd)? (?:ci|test|run (?:format:check|lint|typecheck|build))$/.test(command)
  );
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
