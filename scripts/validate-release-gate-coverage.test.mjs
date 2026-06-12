import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  listValidatorCommands,
  validateReleaseGateCoverage
} from "./validate-release-gate-coverage.mjs";

test("accepts gate files that list every non-test validator command", () => {
  const root = fixtureRoot();

  assert.deepEqual(validateReleaseGateCoverage({ root }), []);
});

test("rejects gate files that omit validator commands", () => {
  const root = fixtureRoot({
    readme: "node scripts/validate-alpha.mjs\n",
    ci: "node scripts/validate-beta.mjs\n"
  });

  assert.deepEqual(validateReleaseGateCoverage({ root }), [
    "README.md must include `node scripts/validate-beta.mjs`.",
    ".github/workflows/ci.yml must include `node scripts/validate-alpha.mjs`."
  ]);
});

test("rejects validator commands hidden as prefixes of longer commands", () => {
  const root = fixtureRoot({
    readme: [
      "node scripts/validate-alpha.mjs",
      "node scripts/validate-beta.mjs --skip-lockfiles"
    ].join("\n"),
    ci: [
      "- run: node scripts/validate-alpha.mjs --skip-lockfiles",
      "- run: node scripts/validate-beta.mjs"
    ].join("\n")
  });

  assert.deepEqual(validateReleaseGateCoverage({ root }), [
    "README.md must include `node scripts/validate-beta.mjs`.",
    ".github/workflows/ci.yml must include `node scripts/validate-alpha.mjs`."
  ]);
});

test("lists non-test validator commands from scripts", () => {
  const root = fixtureRoot();

  assert.deepEqual(listValidatorCommands(root), [
    "node scripts/validate-alpha.mjs",
    "node scripts/validate-beta.mjs"
  ]);
});

function fixtureRoot(overrides = {}) {
  const root = mkdtempSync(join(tmpdir(), "places-release-gate-coverage-"));
  mkdirSync(join(root, "scripts"), { recursive: true });
  mkdirSync(join(root, "docs", "runbooks"), { recursive: true });
  mkdirSync(join(root, ".github", "workflows"), { recursive: true });
  writeFileSync(join(root, "scripts", "validate-alpha.mjs"), "");
  writeFileSync(join(root, "scripts", "validate-beta.mjs"), "");
  writeFileSync(join(root, "scripts", "validate-beta.test.mjs"), "");

  const allCommands = [
    "node scripts/validate-alpha.mjs",
    "node scripts/validate-beta.mjs"
  ].join("\n");

  writeFileSync(join(root, "README.md"), overrides.readme ?? allCommands);
  writeFileSync(join(root, "docs", "deployment.md"), overrides.deployment ?? allCommands);
  writeFileSync(
    join(root, "docs", "runbooks", "production-release.md"),
    overrides.runbook ?? allCommands
  );
  writeFileSync(join(root, ".github", "workflows", "ci.yml"), overrides.ci ?? allCommands);

  return root;
}
