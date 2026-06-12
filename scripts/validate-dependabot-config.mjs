#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REQUIRED_UPDATES = [
  { ecosystem: "github-actions", directory: "/" },
  { ecosystem: "pip", directory: "/backend" },
  { ecosystem: "npm", directory: "/mobile" },
  { ecosystem: "npm", directory: "/admin" },
  { ecosystem: "docker", directory: "/backend" },
  { ecosystem: "docker", directory: "/admin" }
];

if (isMainModule(import.meta.url)) {
  const errors = validateDependabotConfig({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`dependabot_config_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("dependabot_config_ok");
}

export function validateDependabotConfig({ root }) {
  const configPath = resolve(root, ".github", "dependabot.yml");
  if (!existsSync(configPath)) {
    return [".github/dependabot.yml is required."];
  }

  return validateDependabotText(readFileSync(configPath, "utf8"));
}

export function validateDependabotText(text) {
  const errors = [];
  const updateBlocks = extractUpdateBlocks(text);

  if (!hasConfigValue(text, "version", "2")) {
    errors.push(".github/dependabot.yml must use version: 2.");
  }
  if (!/^updates:\s*$/m.test(text)) {
    errors.push(".github/dependabot.yml must define updates.");
  }

  for (const requirement of REQUIRED_UPDATES) {
    const block = updateBlocks.find(
      (candidate) =>
        hasConfigValue(candidate, "package-ecosystem", requirement.ecosystem) &&
        hasConfigValue(candidate, "directory", requirement.directory)
    );

    if (!block) {
      errors.push(
        `.github/dependabot.yml must update ${requirement.ecosystem} dependencies in ${requirement.directory}.`
      );
      continue;
    }

    if (!hasConfigValue(block, "interval", "weekly")) {
      errors.push(
        `.github/dependabot.yml ${requirement.ecosystem} ${requirement.directory} update must run weekly.`
      );
    }
    if (!hasConfigValue(block, "open-pull-requests-limit", "5")) {
      errors.push(
        `.github/dependabot.yml ${requirement.ecosystem} ${requirement.directory} update must limit open pull requests to 5.`
      );
    }
    if (!hasListItem(block, "dependencies")) {
      errors.push(
        `.github/dependabot.yml ${requirement.ecosystem} ${requirement.directory} update must apply the dependencies label.`
      );
    }
  }

  return errors;
}

export function extractUpdateBlocks(text) {
  const lines = text.split(/\r?\n/);
  const blocks = [];
  let current = [];
  let insideUpdates = false;

  for (const line of lines) {
    if (/^updates:\s*$/.test(line)) {
      insideUpdates = true;
      continue;
    }

    if (!insideUpdates) {
      continue;
    }

    if (/^\S/.test(line) && line.trim() !== "") {
      break;
    }

    if (/^\s*-\s+package-ecosystem:\s*/.test(line)) {
      if (current.length > 0) {
        blocks.push(current.join("\n"));
      }
      current = [line];
      continue;
    }

    if (current.length > 0) {
      current.push(line);
    }
  }

  if (current.length > 0) {
    blocks.push(current.join("\n"));
  }

  return blocks;
}

function hasConfigValue(block, key, expectedValue) {
  const pattern = new RegExp(
    `^\\s*(?:-\\s*)?${escapeRegExp(key)}:\\s*["']?${escapeRegExp(expectedValue)}["']?\\s*$`,
    "m"
  );
  return pattern.test(block ?? "");
}

function hasListItem(block, expectedValue) {
  const pattern = new RegExp(`^\\s*-\\s*["']?${escapeRegExp(expectedValue)}["']?\\s*$`, "m");
  return pattern.test(block ?? "");
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
