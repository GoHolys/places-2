#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REQUIRED_JOBS = ["backend", "mobile", "admin", "production-config", "docker"];
const NODE_JOBS = ["backend", "mobile", "admin", "production-config", "docker"];
const REQUIRED_JOB_TIMEOUTS = {
  backend: "30",
  mobile: "20",
  admin: "20",
  "production-config": "10",
  docker: "30"
};
const REQUIRED_BACKEND_STEPS = [
  "python -m pip install --upgrade pip",
  "pip install -c requirements-dev.lock -e \".[dev]\"",
  "ruff format --check .",
  "ruff check .",
  "mypy app",
  "python -m compileall app tests migrations",
  "alembic upgrade head",
  "pytest"
];
const REQUIRED_FRONTEND_APP_STEPS = [
  "npm ci",
  "npm run format:check",
  "npm run lint",
  "npm run typecheck",
  "npm test",
  "npm run build"
];
const REQUIRED_PRODUCTION_CONFIG_STEPS = [
  "node --test scripts/validate-source-artifacts.test.mjs",
  "node scripts/validate-source-artifacts.mjs",
  "node --test scripts/validate-ignore-policy.test.mjs",
  "node scripts/validate-ignore-policy.mjs",
  "node --test scripts/validate-architecture-docs.test.mjs",
  "node scripts/validate-architecture-docs.mjs",
  "node --test scripts/validate-privacy-security-docs.test.mjs",
  "node scripts/validate-privacy-security-docs.mjs",
  "node --test scripts/validate-readme.test.mjs",
  "node scripts/validate-readme.mjs",
  "node --test scripts/validate-deployment-docs.test.mjs",
  "node scripts/validate-deployment-docs.mjs",
  "node --test scripts/validate-verification-docs.test.mjs",
  "node scripts/validate-verification-docs.mjs",
  "node --test scripts/validate-production-readiness-audit.test.mjs",
  "node scripts/validate-production-readiness-audit.mjs",
  "node --test scripts/validate-dependabot-config.test.mjs",
  "node scripts/validate-dependabot-config.mjs",
  "node --test scripts/validate-codeql-workflow.test.mjs",
  "node scripts/validate-codeql-workflow.mjs",
  "node --test scripts/validate-release-runbook.test.mjs",
  "node scripts/validate-release-runbook.mjs",
  "node --test scripts/validate-pr-template.test.mjs",
  "node scripts/validate-pr-template.mjs",
  "node --test scripts/validate-admin-nginx-config.test.mjs",
  "node scripts/validate-admin-nginx-config.mjs",
  "node --test scripts/validate-backend-security-headers.test.mjs",
  "node scripts/validate-backend-security-headers.mjs",
  "node --test scripts/validate-dockerfiles.test.mjs",
  "node scripts/validate-dockerfiles.mjs",
  "node --test scripts/validate-docker-contexts.test.mjs",
  "node scripts/validate-docker-contexts.mjs",
  "node --test scripts/validate-ci-workflow.test.mjs",
  "node scripts/validate-ci-workflow.mjs",
  "node --test scripts/validate-release-gate-coverage.test.mjs",
  "node scripts/validate-release-gate-coverage.mjs",
  "node --test scripts/run-release-gates.test.mjs",
  "node --test scripts/validate-compose-security.test.mjs",
  "node scripts/validate-compose-security.mjs",
  "node --test scripts/validate-compose-runtime.test.mjs",
  "node scripts/validate-compose-runtime.mjs",
  "node --test scripts/validate-env-contract.test.mjs",
  "node scripts/validate-env-contract.mjs",
  "node --test scripts/validate-backend-release-config.test.mjs",
  "node scripts/validate-backend-release-config.mjs",
  "node --test scripts/validate-observability-contract.test.mjs",
  "node scripts/validate-observability-contract.mjs",
  "node --test scripts/validate-analytics-contract.test.mjs",
  "node scripts/validate-analytics-contract.mjs",
  "node --test scripts/validate-privacy-contract.test.mjs",
  "node scripts/validate-privacy-contract.mjs",
  "node --test scripts/validate-preferences-contract.test.mjs",
  "node scripts/validate-preferences-contract.mjs",
  "node --test scripts/validate-ai-contract.test.mjs",
  "node scripts/validate-ai-contract.mjs",
  "node --test scripts/validate-provider-contract.test.mjs",
  "node scripts/validate-provider-contract.mjs",
  "node --test scripts/validate-place-report-contract.test.mjs",
  "node scripts/validate-place-report-contract.mjs",
  "node --test scripts/validate-runtime-manifests.test.mjs",
  "node scripts/validate-runtime-manifests.mjs",
  "node --test scripts/validate-backend-readiness.test.mjs",
  "node scripts/validate-backend-readiness.mjs",
  "node --test scripts/validate-backend-worker-scheduler.test.mjs",
  "node scripts/validate-backend-worker-scheduler.mjs",
  "node --test scripts/validate-backend-migration-schema.test.mjs",
  "node scripts/validate-backend-migration-schema.mjs",
  "node --test scripts/validate-api-contract.test.mjs",
  "node scripts/validate-api-contract.mjs",
  "node --test scripts/validate-discovery-ranking-contract.test.mjs",
  "node scripts/validate-discovery-ranking-contract.mjs",
  "node --test scripts/validate-itinerary-contract.test.mjs",
  "node scripts/validate-itinerary-contract.mjs",
  "node --test scripts/validate-mobile-ui-formatters.test.mjs",
  "node scripts/validate-mobile-ui-formatters.mjs",
  "node --test scripts/validate-admin-ui-schemas.test.mjs",
  "node scripts/validate-admin-ui-schemas.mjs",
  "node --test scripts/validate-backend-authz-contract.test.mjs",
  "node scripts/validate-backend-authz-contract.mjs",
  "node --test scripts/validate-backend-rate-limit-contract.test.mjs",
  "node scripts/validate-backend-rate-limit-contract.mjs",
  "node --test scripts/validate-backend-request-limits.test.mjs",
  "node scripts/validate-backend-request-limits.mjs",
  "node --test scripts/validate-backend-route-responses.test.mjs",
  "node scripts/validate-backend-route-responses.mjs",
  "node --test scripts/validate-backend-schema-contract.test.mjs",
  "node scripts/validate-backend-schema-contract.mjs",
  "node --test scripts/validate-zod-strict-schemas.test.mjs",
  "node scripts/validate-zod-strict-schemas.mjs",
  "node --test scripts/validate-secret-hygiene.test.mjs",
  "node scripts/validate-secret-hygiene.mjs",
  "node --test scripts/validate-backend-lockfiles.test.mjs",
  "node scripts/validate-backend-lockfiles.mjs",
  "node --test scripts/validate-frontend-lockfiles.test.mjs",
  "node scripts/validate-frontend-lockfiles.mjs",
  "node --test scripts/validate-mobile-release-config.test.mjs",
  "node scripts/validate-mobile-release-config.mjs",
  "node --test scripts/smoke-production-release.test.mjs",
  "node scripts/smoke-production-release.mjs --help",
  "node --test scripts/validate-static-architecture.test.mjs",
  "node scripts/validate-static-architecture.mjs"
];

if (isMainModule(import.meta.url)) {
  const errors = validateCiWorkflow({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`ci_workflow_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("ci_workflow_ok");
}

export function validateCiWorkflow({ root }) {
  const workflowPath = resolve(root, ".github", "workflows", "ci.yml");
  if (!existsSync(workflowPath)) {
    return [".github/workflows/ci.yml is required."];
  }

  return validateCiWorkflowText(readFileSync(workflowPath, "utf8"));
}

export function validateCiWorkflowText(text) {
  const errors = [];
  const jobs = extractWorkflowJobs(text);

  checkWorkflowTriggers(errors, text);
  checkTopLevelSecurity(errors, text);
  checkNoLockfileBypass(errors, text);

  for (const job of REQUIRED_JOBS) {
    if (!jobs.has(job)) {
      errors.push(`ci workflow must define the ${job} job.`);
    }
  }

  for (const [job, timeoutMinutes] of Object.entries(REQUIRED_JOB_TIMEOUTS)) {
    const block = jobs.get(job);
    if (block && !hasConfigValue(block, "timeout-minutes", timeoutMinutes)) {
      errors.push(`ci workflow ${job} job must set timeout-minutes: ${timeoutMinutes}.`);
    }
  }

  const backend = jobs.get("backend");
  if (backend && !hasActionWithVersion(backend, "actions/setup-python", "v5")) {
    errors.push("ci workflow backend job must use actions/setup-python@v5.");
  }
  if (backend && !hasConfigValue(backend, "python-version", "3.12")) {
    errors.push('ci workflow backend job must pin python-version: "3.12".');
  }

  for (const job of NODE_JOBS) {
    const block = jobs.get(job);
    if (!block) {
      continue;
    }
    if (!hasActionWithVersion(block, "actions/setup-node", "v4")) {
      errors.push(`ci workflow ${job} job must use actions/setup-node@v4.`);
    }
    if (!hasConfigValue(block, "node-version", "22")) {
      errors.push(`ci workflow ${job} job must pin node-version: 22.`);
    }
  }

  const productionConfig = jobs.get("production-config");
  if (productionConfig) {
    for (const command of REQUIRED_PRODUCTION_CONFIG_STEPS) {
      requireRunStep(errors, productionConfig, "production-config", command);
    }
  }

  const mobile = jobs.get("mobile");
  const admin = jobs.get("admin");
  if (backend) {
    requireRunStep(errors, backend, "backend", "node scripts/validate-backend-lockfiles.mjs");
    for (const command of REQUIRED_BACKEND_STEPS) {
      requireRunStep(errors, backend, "backend", command);
    }
  }
  if (mobile) {
    requireRunStep(
      errors,
      mobile,
      "mobile",
      "node scripts/validate-frontend-lockfiles.mjs mobile"
    );
    for (const command of REQUIRED_FRONTEND_APP_STEPS) {
      requireRunStep(errors, mobile, "mobile", command);
    }
  }
  if (admin) {
    requireRunStep(
      errors,
      admin,
      "admin",
      "node scripts/validate-frontend-lockfiles.mjs admin"
    );
    for (const command of REQUIRED_FRONTEND_APP_STEPS) {
      requireRunStep(errors, admin, "admin", command);
    }
  }

  const docker = jobs.get("docker");
  if (docker) {
    requireRunStep(errors, docker, "docker", "node scripts/validate-backend-lockfiles.mjs");
    requireRunStep(
      errors,
      docker,
      "docker",
      "node scripts/validate-frontend-lockfiles.mjs admin"
    );
    requireRunStep(errors, docker, "docker", "node scripts/validate-dockerfiles.mjs");
    requireRunStep(errors, docker, "docker", "node scripts/validate-docker-contexts.mjs");
    requireRunStep(errors, docker, "docker", "node scripts/validate-compose-security.mjs");
    requireRunStep(errors, docker, "docker", "node scripts/validate-compose-runtime.mjs");
    requireRunStep(errors, docker, "docker", "docker compose --env-file .env.example config");
    requireRunStep(errors, docker, "docker", "docker compose --env-file .env.example build backend admin");
  }

  return errors;
}

function checkWorkflowTriggers(errors, text) {
  const triggers = extractTopLevelBlock(text, "on");
  if (!triggers || !/^\s*pull_request:\s*$/m.test(triggers)) {
    errors.push("ci workflow must run on pull_request.");
  }
  if (!triggers || !/^\s*push:\s*$/m.test(triggers) || !/^\s*branches:\s*\[main\]\s*$/m.test(triggers)) {
    errors.push("ci workflow must run on pushes to main.");
  }
}

function checkTopLevelSecurity(errors, text) {
  const permissions = extractTopLevelBlock(text, "permissions");
  if (!permissions || !hasConfigValue(permissions, "contents", "read")) {
    errors.push("ci workflow must set top-level permissions contents: read.");
  }
  if (/^permissions:\s*(?:write-all|read-all)\s*$/m.test(text) || /^\s*contents:\s*write\s*$/m.test(permissions ?? "")) {
    errors.push("ci workflow must not grant broad or write repository permissions.");
  }

  const concurrency = extractTopLevelBlock(text, "concurrency");
  if (!concurrency || !hasConfigValue(concurrency, "cancel-in-progress", "true")) {
    errors.push("ci workflow must cancel in-progress runs for superseded refs.");
  }
  if (!concurrency || !/^\s*group:\s*\$\{\{\s*github\.workflow\s*\}\}-\$\{\{\s*github\.ref\s*\}\}\s*$/m.test(concurrency)) {
    errors.push("ci workflow concurrency group must use github.workflow and github.ref.");
  }
}

function checkNoLockfileBypass(errors, text) {
  if (/(^|\s)--skip-lockfiles\b/.test(text)) {
    errors.push("ci workflow must not use --skip-lockfiles; CI and release gates require strict lockfile validation.");
  }
}

export function extractWorkflowJobs(text) {
  const lines = text.split(/\r?\n/);
  const jobsLineIndex = lines.findIndex((line) => /^jobs:\s*$/.test(line));
  const jobs = new Map();
  if (jobsLineIndex < 0) {
    return jobs;
  }

  let currentJob = null;
  let currentStart = -1;
  for (let index = jobsLineIndex + 1; index <= lines.length; index += 1) {
    const line = lines[index] ?? "";
    const match = line.match(/^  ([A-Za-z0-9_-]+):\s*$/);
    const reachedEnd = index === lines.length || (/^\S/.test(line) && line.trim() !== "");

    if ((match || reachedEnd) && currentJob !== null) {
      jobs.set(currentJob, lines.slice(currentStart, index).join("\n"));
      currentJob = null;
      currentStart = -1;
    }

    if (match) {
      currentJob = match[1];
      currentStart = index;
    }

    if (reachedEnd) {
      break;
    }
  }

  return jobs;
}

export function extractTopLevelBlock(text, key) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => line.match(new RegExp(`^${escapeRegExp(key)}:\\s*(?:#.*)?$`)));
  if (start < 0) {
    return null;
  }

  let end = lines.length;
  for (let index = start + 1; index < lines.length; index += 1) {
    if (/^\S/.test(lines[index]) && lines[index].trim() !== "") {
      end = index;
      break;
    }
  }

  return lines.slice(start, end).join("\n");
}

export function hasActionWithVersion(block, action, version) {
  return new RegExp(`uses:\\s*${escapeRegExp(action)}@${escapeRegExp(version)}\\s*$`, "m").test(
    block ?? ""
  );
}

export function hasConfigValue(block, key, expectedValue) {
  const pattern = new RegExp(
    `^\\s*${escapeRegExp(key)}:\\s*["']?${escapeRegExp(expectedValue)}["']?\\s*$`,
    "m"
  );
  return pattern.test(block ?? "");
}

export function hasRunStep(block, command) {
  return new RegExp(`^\\s*(?:-\\s*)?run:\\s*${escapeRegExp(command)}\\s*$`, "m").test(block ?? "");
}

function requireRunStep(errors, block, job, command) {
  if (!hasRunStep(block, command)) {
    errors.push(`ci workflow ${job} job must run \`${command}\`.`);
  }
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
