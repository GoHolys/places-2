#!/usr/bin/env node

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REQUIRED_GATE_FILES = [
  { path: ["README.md"], label: "README.md" },
  { path: ["docs", "deployment.md"], label: "docs/deployment.md" },
  {
    path: ["docs", "runbooks", "production-release.md"],
    label: "docs/runbooks/production-release.md"
  },
  { path: [".github", "workflows", "ci.yml"], label: ".github/workflows/ci.yml" }
];

if (isMainModule(import.meta.url)) {
  const errors = validateReleaseGateCoverage({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`release_gate_coverage_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("release_gate_coverage_ok");
}

export function validateReleaseGateCoverage({ root }) {
  const scriptCommands = listValidatorCommands(root);
  const errors = [];

  if (scriptCommands.length === 0) {
    errors.push("scripts/ must contain dependency-free validate-*.mjs gates.");
  }

  for (const gateFile of REQUIRED_GATE_FILES) {
    const filePath = resolve(root, ...gateFile.path);
    if (!existsSync(filePath)) {
      errors.push(`${gateFile.label} is required for release gate coverage.`);
      continue;
    }

    const text = readFileSync(filePath, "utf8");
    for (const command of scriptCommands) {
      if (!hasStandaloneCommand(text, command)) {
        errors.push(`${gateFile.label} must include \`${command}\`.`);
      }
    }
  }

  return errors;
}

export function listValidatorCommands(root) {
  const scriptsPath = resolve(root, "scripts");
  if (!existsSync(scriptsPath)) {
    return [];
  }

  return readdirSync(scriptsPath, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .filter((name) => /^validate-.+\.mjs$/.test(name) && !name.endsWith(".test.mjs"))
    .sort((left, right) => left.localeCompare(right))
    .map((name) => `node scripts/${name}`);
}

function hasStandaloneCommand(text, command) {
  const escapedCommand = escapeRegExp(command);
  const pattern = new RegExp(
    `(^|\\r?\\n)\\s*(?:-\\s*)?(?:run:\\s*)?${escapedCommand}\\s*(?:\\r?\\n|$)`
  );
  return pattern.test(text);
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
