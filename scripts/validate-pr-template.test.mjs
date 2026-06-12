import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { validatePrTemplate, validatePrTemplateText } from "./validate-pr-template.mjs";

test("accepts a production-focused pull request template", () => {
  assert.deepEqual(validatePrTemplateText(validTemplate()), []);
});

test("rejects missing headings and critical review topics", () => {
  const template = validTemplate()
    .replace("## Risk And Rollback\n", "")
    .replace("Dependency lockfiles and mobile EAS release configuration", "Package files")
    .replace("Database migrations", "schema changes")
    .replace("Observability, Sentry, OpenTelemetry, analytics, and alerting", "monitoring");

  assert.deepEqual(validatePrTemplateText(template), [
    "pull request template must include ## Risk And Rollback.",
    'pull request template must mention "Dependency lockfiles and mobile EAS release configuration".',
    'pull request template must mention "Database migrations".',
    'pull request template must mention "Observability, Sentry, OpenTelemetry, analytics, and alerting".'
  ]);
});

test("rejects templates without enough checklist items", () => {
  const template = `# Summary

## Production Readiness Checklist

- [ ] Tests, lint, type checks, and builds were run.

## Verification

List exact commands, CI run URLs, screenshots, or smoke-test output.

## Risk And Rollback
`;

  assert.match(
    validatePrTemplateText(template).join("\n"),
    /pull request template must include at least 8 checklist items/
  );
});

test("validates pull_request_template.md from a root directory", () => {
  const root = mkdtempSync(join(tmpdir(), "places-pr-template-"));
  mkdirSync(join(root, ".github"), { recursive: true });
  writeFileSync(join(root, ".github", "pull_request_template.md"), validTemplate());

  assert.deepEqual(validatePrTemplate({ root }), []);
});

function validTemplate() {
  return `# Summary

## Production Readiness Checklist

- [ ] Tests, lint, type checks, and builds were run or the blocker is documented.
- [ ] Dependency lockfiles and mobile EAS release configuration were validated or the blocker is documented.
- [ ] Database migrations are backward compatible, reviewed, and have a rollback plan, or no migrations are included.
- [ ] Environment variables, secrets, and runtime configuration changes are documented.
- [ ] Privacy, location, authentication, authorization, and rate-limit impact was reviewed.
- [ ] Provider/API cost, quota, cache, and fallback behavior was reviewed.
- [ ] Observability, Sentry, OpenTelemetry, analytics, and alerting impact was reviewed.
- [ ] Mobile EAS, admin, backend, and Docker release impact was reviewed.
- [ ] Rollout, smoke-test, monitoring, and rollback steps are clear.

## Verification

List exact commands, CI run URLs, screenshots, or smoke-test output.

## Risk And Rollback
`;
}
