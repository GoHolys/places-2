#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REQUIRED_HEADINGS = [
  "# Deployment",
  "## Local",
  "## Staging And Production",
  "## Release Gates"
];

const REQUIRED_COMMANDS = [
  "node scripts/validate-backend-lockfiles.mjs",
  "node scripts/validate-frontend-lockfiles.mjs",
  "node scripts/validate-source-artifacts.mjs",
  "node scripts/validate-ignore-policy.mjs",
  "node scripts/validate-architecture-docs.mjs",
  "node scripts/validate-privacy-security-docs.mjs",
  "node scripts/validate-readme.mjs",
  "node scripts/validate-deployment-docs.mjs",
  "node scripts/validate-verification-docs.mjs",
  "node scripts/validate-production-readiness-audit.mjs",
  "node scripts/validate-ci-workflow.mjs",
  "node scripts/validate-release-runbook.mjs",
  "node scripts/validate-release-gate-coverage.mjs",
  "node scripts/validate-pr-template.mjs",
  "node scripts/validate-backend-readiness.mjs",
  "node scripts/validate-backend-worker-scheduler.mjs",
  "node scripts/validate-backend-request-limits.mjs",
  "node scripts/validate-compose-runtime.mjs",
  "node scripts/validate-mobile-release-config.mjs",
  "node scripts/validate-static-architecture.mjs",
  "node scripts/run-release-gates.mjs",
  "docker compose up --build",
  "docker compose run --rm backend places-admin validate-config",
  "docker compose run --rm backend places-admin create-admin",
  "ruff format --check .",
  "ruff check .",
  "mypy app",
  "python -m compileall app tests migrations",
  "alembic upgrade head",
  "pytest",
  "npm.cmd run format:check",
  "npm.cmd run lint",
  "npm.cmd run typecheck",
  "npm.cmd test",
  "npm.cmd run build",
  "node scripts/smoke-production-release.mjs",
  "places-admin smoke-ai --confirm-paid-call"
];

const REQUIRED_PHRASES = [
  "backend/requirements.lock",
  "backend/requirements-dev.lock",
  "mobile/package-lock.json",
  "admin/package-lock.json",
  "Managed PostgreSQL with PostGIS, TLS, and backups",
  "Managed Redis with TLS",
  "`rediss://`",
  "`JWT_SECRET_KEY` must be random",
  "Bind the mobile app to its real EAS project",
  "GOOGLE_PLACES_DAILY_CALL_LIMIT",
  "manual approval",
  "database backup",
  "rollback plan",
  "init: true",
  "pids_limit: 256",
  "read-only filesystems",
  "dropped capabilities",
  "no-new-privileges",
  "public HTTPS origins with no path prefix",
  "origin-only HTTPS public API/admin origins",
  "at least one configured frontend CORS origin",
  "`--skip-lockfiles`",
  "production release approval requires the default",
  "strict runner",
  "SMOKE_REQUIRE_PROVIDER_REFRESH",
  "SMOKE_MIN_RESULTS",
  "SMOKE_FETCH_PHOTO"
];

if (isMainModule(import.meta.url)) {
  const errors = validateDeploymentDocs({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`deployment_docs_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("deployment_docs_ok");
}

export function validateDeploymentDocs({ root }) {
  const deploymentPath = resolve(root, "docs", "deployment.md");
  if (!existsSync(deploymentPath)) {
    return ["docs/deployment.md is required."];
  }

  return validateDeploymentDocsText(readFileSync(deploymentPath, "utf8"));
}

export function validateDeploymentDocsText(text) {
  const errors = [];

  for (const heading of REQUIRED_HEADINGS) {
    if (!text.includes(heading)) {
      errors.push(`docs/deployment.md must include ${heading}.`);
    }
  }

  for (const command of REQUIRED_COMMANDS) {
    if (!hasRequiredCommand(text, command)) {
      errors.push(`docs/deployment.md must include \`${command}\`.`);
    }
  }

  for (const phrase of REQUIRED_PHRASES) {
    if (!text.includes(phrase)) {
      errors.push(`docs/deployment.md must mention "${phrase}".`);
    }
  }

  return errors;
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
