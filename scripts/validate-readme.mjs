#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REQUIRED_HEADINGS = [
  "# Smart Tourist Discovery",
  "## Apps",
  "## Local Services",
  "## Required Runtime Configuration",
  "## Backend Checks",
  "## Frontend Checks",
  "## Deployment Notes",
  "## Docs"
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
  "node scripts/validate-dependabot-config.mjs",
  "node scripts/validate-codeql-workflow.mjs",
  "node scripts/validate-ci-workflow.mjs",
  "node scripts/validate-release-runbook.mjs",
  "node scripts/validate-release-gate-coverage.mjs",
  "node scripts/validate-pr-template.mjs",
  "node scripts/validate-runtime-manifests.mjs",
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
  "node scripts/validate-admin-nginx-config.mjs",
  "node scripts/validate-dockerfiles.mjs",
  "node scripts/validate-docker-contexts.mjs",
  "node scripts/validate-compose-security.mjs",
  "node scripts/validate-mobile-release-config.mjs",
  "node scripts/validate-static-architecture.mjs",
  "node scripts/run-release-gates.mjs",
  "docker compose up --build",
  "ruff format --check .",
  "ruff check .",
  "mypy app",
  "python -m compileall app tests migrations",
  "alembic upgrade head",
  "pytest",
  "npm.cmd ci",
  "npm.cmd run format:check",
  "npm.cmd run typecheck",
  "npm.cmd run lint",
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
  "Generate and commit those files",
  "PostgreSQL/PostGIS",
  "Redis",
  "Google Places API key",
  "OpenAI API key",
  "Sentry DSNs",
  "init: true",
  "pids_limit: 256",
  "read-only root filesystems",
  "no-new-privileges:true",
  "dropped Linux capabilities",
  "The app intentionally does not ship mock production providers or in-memory persistence.",
  "public HTTPS origins with no path prefix",
  "Backend `API_BASE_URL`",
  "valid UTF-8 bytes",
  "`--skip-lockfiles`",
  "do not use that option for production release approval",
  "managed infrastructure provisioning"
];

const REQUIRED_DOC_LINKS = [
  "[Architecture](docs/architecture.md)",
  "[Privacy and security](docs/privacy-security.md)",
  "[Deployment](docs/deployment.md)",
  "[Production release runbook](docs/runbooks/production-release.md)",
  "[Verification](docs/verification.md)",
  "[Production readiness audit](docs/production-readiness-audit.md)"
];

if (isMainModule(import.meta.url)) {
  const errors = validateReadme({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`readme_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("readme_ok");
}

export function validateReadme({ root }) {
  const readmePath = resolve(root, "README.md");
  if (!existsSync(readmePath)) {
    return ["README.md is required."];
  }

  return validateReadmeText(readFileSync(readmePath, "utf8"));
}

export function validateReadmeText(text) {
  const errors = [];

  for (const heading of REQUIRED_HEADINGS) {
    if (!text.includes(heading)) {
      errors.push(`README.md must include ${heading}.`);
    }
  }

  for (const command of REQUIRED_COMMANDS) {
    if (!hasRequiredCommand(text, command)) {
      errors.push(`README.md must include \`${command}\`.`);
    }
  }

  for (const phrase of REQUIRED_PHRASES) {
    if (!text.includes(phrase)) {
      errors.push(`README.md must mention "${phrase}".`);
    }
  }

  for (const link of REQUIRED_DOC_LINKS) {
    if (!text.includes(link)) {
      errors.push(`README.md must link ${link}.`);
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
