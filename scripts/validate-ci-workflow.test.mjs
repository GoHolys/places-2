import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  extractWorkflowJobs,
  extractTopLevelBlock,
  hasActionWithVersion,
  hasConfigValue,
  validateCiWorkflow,
  validateCiWorkflowText
} from "./validate-ci-workflow.mjs";

test("accepts a pinned production CI workflow", () => {
  assert.deepEqual(validateCiWorkflowText(validWorkflow()), []);
});

test("rejects missing jobs and unpinned runtimes", () => {
  const workflow = validWorkflow()
    .replace(/  admin:[\s\S]*?\n\n  production-config:/, "  production-config:")
    .replace("actions/setup-python@v5", "actions/setup-python@v4")
    .replace('python-version: "3.12"', 'python-version: "3.11"')
    .replace("actions/setup-node@v4", "actions/cache@v4");

  assert.deepEqual(validateCiWorkflowText(workflow), [
    "ci workflow must define the admin job.",
    "ci workflow backend job must use actions/setup-python@v5.",
    'ci workflow backend job must pin python-version: "3.12".',
    "ci workflow backend job must use actions/setup-node@v4."
  ]);
});

test("rejects broad permissions, missing concurrency, and missing timeouts", () => {
  const workflow = validWorkflow()
    .replace("permissions:\n  contents: read\n\n", "permissions: write-all\n\n")
    .replace(
      "concurrency:\n  group: ${{ github.workflow }}-${{ github.ref }}\n  cancel-in-progress: true\n\n",
      ""
    )
    .replace("    timeout-minutes: 20\n    steps:", "    steps:");

  assert.deepEqual(validateCiWorkflowText(workflow), [
    "ci workflow must set top-level permissions contents: read.",
    "ci workflow must not grant broad or write repository permissions.",
    "ci workflow must cancel in-progress runs for superseded refs.",
    "ci workflow concurrency group must use github.workflow and github.ref.",
    "ci workflow mobile job must set timeout-minutes: 20."
  ]);
});

test("rejects missing required workflow triggers", () => {
  const workflow = validWorkflow().replace(
    "on:\n  pull_request:\n  push:\n    branches: [main]\n\n",
    "on:\n  workflow_dispatch:\n\n"
  );

  assert.deepEqual(validateCiWorkflowText(workflow), [
    "ci workflow must run on pull_request.",
    "ci workflow must run on pushes to main."
  ]);
});

test("rejects missing workflow self-checks and docker gates", () => {
  const productionCommands = [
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

  let workflow = validWorkflow();
  for (const command of productionCommands) {
    workflow = removeRunStepFromJob(workflow, "production-config", command);
  }
  for (const command of [
    "node scripts/validate-backend-lockfiles.mjs",
    "node scripts/validate-frontend-lockfiles.mjs admin",
    "node scripts/validate-dockerfiles.mjs",
    "node scripts/validate-docker-contexts.mjs",
    "node scripts/validate-compose-security.mjs",
    "node scripts/validate-compose-runtime.mjs",
    "docker compose --env-file .env.example config"
  ]) {
    workflow = removeRunStepFromJob(workflow, "docker", command);
  }

  assert.deepEqual(validateCiWorkflowText(workflow), [
    ...productionCommands.map(
      (command) => `ci workflow production-config job must run \`${command}\`.`
    ),
    "ci workflow docker job must run `node scripts/validate-backend-lockfiles.mjs`.",
    "ci workflow docker job must run `node scripts/validate-frontend-lockfiles.mjs admin`.",
    "ci workflow docker job must run `node scripts/validate-dockerfiles.mjs`.",
    "ci workflow docker job must run `node scripts/validate-docker-contexts.mjs`.",
    "ci workflow docker job must run `node scripts/validate-compose-security.mjs`.",
    "ci workflow docker job must run `node scripts/validate-compose-runtime.mjs`.",
    "ci workflow docker job must run `docker compose --env-file .env.example config`."
  ]);
});

test("rejects app jobs that skip hardened lockfile validators", () => {
  const workflow = validWorkflow()
    .replace("      - run: node scripts/validate-backend-lockfiles.mjs\n", "")
    .replace("      - run: node scripts/validate-frontend-lockfiles.mjs mobile\n", "")
    .replace("      - run: node scripts/validate-frontend-lockfiles.mjs admin\n", "");

  assert.deepEqual(validateCiWorkflowText(workflow), [
    "ci workflow backend job must run `node scripts/validate-backend-lockfiles.mjs`.",
    "ci workflow mobile job must run `node scripts/validate-frontend-lockfiles.mjs mobile`.",
    "ci workflow admin job must run `node scripts/validate-frontend-lockfiles.mjs admin`."
  ]);
});

test("rejects app jobs without full quality and build gates", () => {
  let workflow = validWorkflow();
  for (const [job, commands] of [
    [
      "backend",
      [
        "ruff format --check .",
        "ruff check .",
        "mypy app",
        "python -m compileall app tests migrations",
        "alembic upgrade head"
      ]
    ],
    ["mobile", ["npm run format:check", "npm run typecheck", "npm run build"]],
    ["admin", ["npm run lint", "npm test", "npm run build"]]
  ]) {
    for (const command of commands) {
      workflow = removeRunStepFromJob(workflow, job, command);
    }
  }

  assert.deepEqual(validateCiWorkflowText(workflow), [
    "ci workflow backend job must run `ruff format --check .`.",
    "ci workflow backend job must run `ruff check .`.",
    "ci workflow backend job must run `mypy app`.",
    "ci workflow backend job must run `python -m compileall app tests migrations`.",
    "ci workflow backend job must run `alembic upgrade head`.",
    "ci workflow mobile job must run `npm run format:check`.",
    "ci workflow mobile job must run `npm run typecheck`.",
    "ci workflow mobile job must run `npm run build`.",
    "ci workflow admin job must run `npm run lint`.",
    "ci workflow admin job must run `npm test`.",
    "ci workflow admin job must run `npm run build`."
  ]);
});

test("rejects lockfile bypass flags in CI", () => {
  const workflow = validWorkflow().replace(
    "      - run: node --test scripts/run-release-gates.test.mjs\n",
    "      - run: node --test scripts/run-release-gates.test.mjs\n" +
      "      - run: node scripts/run-release-gates.mjs --skip-lockfiles\n"
  );

  assert.deepEqual(validateCiWorkflowText(workflow), [
    "ci workflow must not use --skip-lockfiles; CI and release gates require strict lockfile validation."
  ]);
});

test("validates ci.yml from a root directory", () => {
  const root = mkdtempSync(join(tmpdir(), "places-ci-workflow-"));
  mkdirSync(join(root, ".github", "workflows"), { recursive: true });
  writeFileSync(join(root, ".github", "workflows", "ci.yml"), validWorkflow());

  assert.deepEqual(validateCiWorkflow({ root }), []);
});

test("extracts jobs and detects pinned action configuration", () => {
  const jobs = extractWorkflowJobs(validWorkflow());
  assert.deepEqual([...jobs.keys()], ["backend", "mobile", "admin", "production-config", "docker"]);
  assert.match(extractTopLevelBlock(validWorkflow(), "permissions"), /contents: read/);
  assert.equal(hasActionWithVersion(jobs.get("mobile"), "actions/setup-node", "v4"), true);
  assert.equal(hasConfigValue(jobs.get("backend"), "python-version", "3.12"), true);
});

function validWorkflow() {
  return `name: ci

on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

concurrency:
  group: \${{ github.workflow }}-\${{ github.ref }}
  cancel-in-progress: true

jobs:
  backend:
    runs-on: ubuntu-latest
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: "3.12"
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: node scripts/validate-backend-lockfiles.mjs
      - run: python -m pip install --upgrade pip
      - run: pip install -c requirements-dev.lock -e ".[dev]"
      - run: ruff format --check .
      - run: ruff check .
      - run: mypy app
      - run: python -m compileall app tests migrations
      - run: alembic upgrade head
      - run: pytest

  mobile:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: node scripts/validate-frontend-lockfiles.mjs mobile
      - run: npm ci
      - run: npm run format:check
      - run: npm run lint
      - run: npm run typecheck
      - run: npm test
      - run: npm run build

  admin:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: node scripts/validate-frontend-lockfiles.mjs admin
      - run: npm ci
      - run: npm run format:check
      - run: npm run lint
      - run: npm run typecheck
      - run: npm test
      - run: npm run build

  production-config:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: node --test scripts/validate-source-artifacts.test.mjs
      - run: node scripts/validate-source-artifacts.mjs
      - run: node --test scripts/validate-ignore-policy.test.mjs
      - run: node scripts/validate-ignore-policy.mjs
      - run: node --test scripts/validate-architecture-docs.test.mjs
      - run: node scripts/validate-architecture-docs.mjs
      - run: node --test scripts/validate-privacy-security-docs.test.mjs
      - run: node scripts/validate-privacy-security-docs.mjs
      - run: node --test scripts/validate-readme.test.mjs
      - run: node scripts/validate-readme.mjs
      - run: node --test scripts/validate-deployment-docs.test.mjs
      - run: node scripts/validate-deployment-docs.mjs
      - run: node --test scripts/validate-verification-docs.test.mjs
      - run: node scripts/validate-verification-docs.mjs
      - run: node --test scripts/validate-production-readiness-audit.test.mjs
      - run: node scripts/validate-production-readiness-audit.mjs
      - run: node --test scripts/validate-dependabot-config.test.mjs
      - run: node scripts/validate-dependabot-config.mjs
      - run: node --test scripts/validate-codeql-workflow.test.mjs
      - run: node scripts/validate-codeql-workflow.mjs
      - run: node --test scripts/validate-release-runbook.test.mjs
      - run: node scripts/validate-release-runbook.mjs
      - run: node --test scripts/validate-pr-template.test.mjs
      - run: node scripts/validate-pr-template.mjs
      - run: node --test scripts/validate-admin-nginx-config.test.mjs
      - run: node scripts/validate-admin-nginx-config.mjs
      - run: node --test scripts/validate-backend-security-headers.test.mjs
      - run: node scripts/validate-backend-security-headers.mjs
      - run: node --test scripts/validate-dockerfiles.test.mjs
      - run: node scripts/validate-dockerfiles.mjs
      - run: node --test scripts/validate-docker-contexts.test.mjs
      - run: node scripts/validate-docker-contexts.mjs
      - run: node --test scripts/validate-ci-workflow.test.mjs
      - run: node scripts/validate-ci-workflow.mjs
      - run: node --test scripts/validate-release-gate-coverage.test.mjs
      - run: node scripts/validate-release-gate-coverage.mjs
      - run: node --test scripts/run-release-gates.test.mjs
      - run: node --test scripts/validate-compose-security.test.mjs
      - run: node scripts/validate-compose-security.mjs
      - run: node --test scripts/validate-compose-runtime.test.mjs
      - run: node scripts/validate-compose-runtime.mjs
      - run: node --test scripts/validate-env-contract.test.mjs
      - run: node scripts/validate-env-contract.mjs
      - run: node --test scripts/validate-backend-release-config.test.mjs
      - run: node scripts/validate-backend-release-config.mjs
      - run: node --test scripts/validate-observability-contract.test.mjs
      - run: node scripts/validate-observability-contract.mjs
      - run: node --test scripts/validate-analytics-contract.test.mjs
      - run: node scripts/validate-analytics-contract.mjs
      - run: node --test scripts/validate-privacy-contract.test.mjs
      - run: node scripts/validate-privacy-contract.mjs
      - run: node --test scripts/validate-preferences-contract.test.mjs
      - run: node scripts/validate-preferences-contract.mjs
      - run: node --test scripts/validate-ai-contract.test.mjs
      - run: node scripts/validate-ai-contract.mjs
      - run: node --test scripts/validate-provider-contract.test.mjs
      - run: node scripts/validate-provider-contract.mjs
      - run: node --test scripts/validate-place-report-contract.test.mjs
      - run: node scripts/validate-place-report-contract.mjs
      - run: node --test scripts/validate-runtime-manifests.test.mjs
      - run: node scripts/validate-runtime-manifests.mjs
      - run: node --test scripts/validate-backend-readiness.test.mjs
      - run: node scripts/validate-backend-readiness.mjs
      - run: node --test scripts/validate-backend-worker-scheduler.test.mjs
      - run: node scripts/validate-backend-worker-scheduler.mjs
      - run: node --test scripts/validate-backend-migration-schema.test.mjs
      - run: node scripts/validate-backend-migration-schema.mjs
      - run: node --test scripts/validate-api-contract.test.mjs
      - run: node scripts/validate-api-contract.mjs
      - run: node --test scripts/validate-discovery-ranking-contract.test.mjs
      - run: node scripts/validate-discovery-ranking-contract.mjs
      - run: node --test scripts/validate-itinerary-contract.test.mjs
      - run: node scripts/validate-itinerary-contract.mjs
      - run: node --test scripts/validate-mobile-ui-formatters.test.mjs
      - run: node scripts/validate-mobile-ui-formatters.mjs
      - run: node --test scripts/validate-admin-ui-schemas.test.mjs
      - run: node scripts/validate-admin-ui-schemas.mjs
      - run: node --test scripts/validate-backend-authz-contract.test.mjs
      - run: node scripts/validate-backend-authz-contract.mjs
      - run: node --test scripts/validate-backend-rate-limit-contract.test.mjs
      - run: node scripts/validate-backend-rate-limit-contract.mjs
      - run: node --test scripts/validate-backend-request-limits.test.mjs
      - run: node scripts/validate-backend-request-limits.mjs
      - run: node --test scripts/validate-backend-route-responses.test.mjs
      - run: node scripts/validate-backend-route-responses.mjs
      - run: node --test scripts/validate-backend-schema-contract.test.mjs
      - run: node scripts/validate-backend-schema-contract.mjs
      - run: node --test scripts/validate-zod-strict-schemas.test.mjs
      - run: node scripts/validate-zod-strict-schemas.mjs
      - run: node --test scripts/validate-secret-hygiene.test.mjs
      - run: node scripts/validate-secret-hygiene.mjs
      - run: node --test scripts/validate-backend-lockfiles.test.mjs
      - run: node scripts/validate-backend-lockfiles.mjs
      - run: node --test scripts/validate-frontend-lockfiles.test.mjs
      - run: node scripts/validate-frontend-lockfiles.mjs
      - run: node --test scripts/validate-mobile-release-config.test.mjs
      - run: node scripts/validate-mobile-release-config.mjs
      - run: node --test scripts/smoke-production-release.test.mjs
      - run: node scripts/smoke-production-release.mjs --help
      - run: node --test scripts/validate-static-architecture.test.mjs
      - run: node scripts/validate-static-architecture.mjs

  docker:
    runs-on: ubuntu-latest
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: node scripts/validate-backend-lockfiles.mjs
      - run: node scripts/validate-frontend-lockfiles.mjs admin
      - run: node scripts/validate-dockerfiles.mjs
      - run: node scripts/validate-docker-contexts.mjs
      - run: node scripts/validate-compose-security.mjs
      - run: node scripts/validate-compose-runtime.mjs
      - run: docker compose --env-file .env.example config
      - run: docker compose --env-file .env.example build backend admin
`;
}

function removeRunStepFromJob(workflow, jobName, command) {
  const block = extractWorkflowJobs(workflow).get(jobName);
  assert.ok(block, `${jobName} job should exist`);
  return workflow.replace(block, block.replace(`      - run: ${command}\n`, ""));
}
