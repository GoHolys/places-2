import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  extractUpdateBlocks,
  validateDependabotConfig,
  validateDependabotText
} from "./validate-dependabot-config.mjs";

test("accepts required dependency automation coverage", () => {
  assert.deepEqual(validateDependabotText(validDependabotConfig()), []);
});

test("rejects missing ecosystems and directories", () => {
  const config = validDependabotConfig()
    .replace(dependabotBlock({ ecosystem: "pip", directory: "/backend", label: "backend" }), "")
    .replace(dependabotBlock({ ecosystem: "docker", directory: "/admin", label: "admin" }), "");

  assert.deepEqual(validateDependabotText(config), [
    ".github/dependabot.yml must update pip dependencies in /backend.",
    ".github/dependabot.yml must update docker dependencies in /admin."
  ]);
});

test("rejects non-weekly schedules, unlimited pull requests, and missing labels", () => {
  const config = validDependabotConfig()
    .replace('interval: "weekly"', 'interval: "monthly"')
    .replace("open-pull-requests-limit: 5", "open-pull-requests-limit: 20")
    .replace('      - "dependencies"\n', "");

  assert.deepEqual(validateDependabotText(config), [
    ".github/dependabot.yml github-actions / update must run weekly.",
    ".github/dependabot.yml github-actions / update must limit open pull requests to 5.",
    ".github/dependabot.yml github-actions / update must apply the dependencies label."
  ]);
});

test("validates dependabot.yml from a root directory", () => {
  const root = mkdtempSync(join(tmpdir(), "places-dependabot-"));
  mkdirSync(join(root, ".github"), { recursive: true });
  writeFileSync(join(root, ".github", "dependabot.yml"), validDependabotConfig());

  assert.deepEqual(validateDependabotConfig({ root }), []);
});

test("extracts update blocks", () => {
  const blocks = extractUpdateBlocks(validDependabotConfig());
  assert.equal(blocks.length, 6);
  assert.match(blocks[0], /package-ecosystem: "github-actions"/);
  assert.match(blocks[5], /directory: "\/admin"/);
});

function validDependabotConfig() {
  return `version: 2
updates:
${dependabotBlock({ ecosystem: "github-actions", directory: "/", label: "ci" })}
${dependabotBlock({ ecosystem: "pip", directory: "/backend", label: "backend" })}
${dependabotBlock({ ecosystem: "npm", directory: "/mobile", label: "mobile" })}
${dependabotBlock({ ecosystem: "npm", directory: "/admin", label: "admin" })}
${dependabotBlock({ ecosystem: "docker", directory: "/backend", label: "backend" })}
${dependabotBlock({ ecosystem: "docker", directory: "/admin", label: "admin" })}`;
}

function dependabotBlock({ ecosystem, directory, label }) {
  return `  - package-ecosystem: "${ecosystem}"
    directory: "${directory}"
    schedule:
      interval: "weekly"
    open-pull-requests-limit: 5
    labels:
      - "dependencies"
      - "${label}"
`;
}
