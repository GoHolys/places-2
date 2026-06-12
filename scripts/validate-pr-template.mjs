#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REQUIRED_HEADINGS = [
  "# Summary",
  "## Production Readiness Checklist",
  "## Verification",
  "## Risk And Rollback"
];

const REQUIRED_PHRASES = [
  "Tests, lint, type checks, and builds",
  "Dependency lockfiles and mobile EAS release configuration",
  "Database migrations",
  "rollback plan",
  "Environment variables, secrets, and runtime configuration",
  "Privacy, location, authentication, authorization, and rate-limit",
  "Provider/API cost, quota, cache, and fallback",
  "Observability, Sentry, OpenTelemetry, analytics, and alerting",
  "Mobile EAS, admin, backend, and Docker",
  "Rollout, smoke-test, monitoring, and rollback",
  "exact commands, CI run URLs, screenshots, or smoke-test output"
];

if (isMainModule(import.meta.url)) {
  const errors = validatePrTemplate({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`pr_template_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("pr_template_ok");
}

export function validatePrTemplate({ root }) {
  const templatePath = resolve(root, ".github", "pull_request_template.md");
  if (!existsSync(templatePath)) {
    return [".github/pull_request_template.md is required."];
  }

  return validatePrTemplateText(readFileSync(templatePath, "utf8"));
}

export function validatePrTemplateText(text) {
  const errors = [];

  for (const heading of REQUIRED_HEADINGS) {
    if (!text.includes(heading)) {
      errors.push(`pull request template must include ${heading}.`);
    }
  }

  for (const phrase of REQUIRED_PHRASES) {
    if (!text.includes(phrase)) {
      errors.push(`pull request template must mention "${phrase}".`);
    }
  }

  const checklistItems = text.match(/^\s*-\s+\[[ xX]\]/gm) ?? [];
  if (checklistItems.length < 8) {
    errors.push("pull request template must include at least 8 checklist items.");
  }

  return errors;
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
