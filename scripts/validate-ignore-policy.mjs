#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REQUIRED_IGNORE_PATTERNS = [
  ".venv",
  "venv",
  "__pycache__",
  ".pytest_cache",
  ".ruff_cache",
  ".mypy_cache",
  "node_modules",
  "dist",
  "build",
  ".expo",
  "coverage",
  ".env",
  ".env.*",
  "!.env.example",
  "*.log",
  "*.sqlite",
  "*.db"
];

const REQUIRED_LOCKFILES = [
  "backend/requirements.lock",
  "backend/requirements-dev.lock",
  "mobile/package-lock.json",
  "admin/package-lock.json"
];

if (isMainModule(import.meta.url)) {
  const errors = validateIgnorePolicy({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`ignore_policy_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("ignore_policy_ok");
}

export function validateIgnorePolicy({ root }) {
  const gitignorePath = resolve(root, ".gitignore");
  if (!existsSync(gitignorePath)) {
    return [".gitignore is required."];
  }

  return validateGitignoreText(readFileSync(gitignorePath, "utf8"));
}

export function validateGitignoreText(text) {
  const errors = [];
  const patterns = parseGitignorePatterns(text);
  const normalizedPatternSet = new Set(patterns.map((pattern) => pattern.normalized));

  for (const requiredPattern of REQUIRED_IGNORE_PATTERNS) {
    if (!normalizedPatternSet.has(requiredPattern)) {
      errors.push(`.gitignore must include ${requiredPattern}.`);
    }
  }

  for (const lockfilePath of REQUIRED_LOCKFILES) {
    if (isIgnoredByPatterns(lockfilePath, patterns)) {
      errors.push(`.gitignore must not ignore required lockfile ${lockfilePath}.`);
    }
  }

  return errors;
}

export function parseGitignorePatterns(text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => {
      const negated = line.startsWith("!");
      const rawPattern = negated ? line.slice(1) : line;
      const normalized = `${negated ? "!" : ""}${normalizeGitignorePattern(rawPattern)}`;
      return {
        negated,
        normalized,
        pattern: normalizeGitignorePattern(rawPattern)
      };
    });
}

function isIgnoredByPatterns(path, patterns) {
  let ignored = false;
  for (const pattern of patterns) {
    if (gitignorePatternMatchesPath(pattern.pattern, path)) {
      ignored = !pattern.negated;
    }
  }
  return ignored;
}

function gitignorePatternMatchesPath(pattern, path) {
  const normalizedPath = path.replace(/\\/g, "/").replace(/^\/+/, "");
  const normalizedPattern = normalizeGitignorePattern(pattern);
  if (!normalizedPattern) {
    return false;
  }
  if (!normalizedPattern.includes("/")) {
    const basename = normalizedPath.split("/").at(-1) ?? "";
    return globMatches(normalizedPattern, basename);
  }
  return globMatches(normalizedPattern, normalizedPath);
}

function normalizeGitignorePattern(pattern) {
  return pattern.replace(/\\/g, "/").replace(/^\/+/, "").replace(/\/+$/, "");
}

function globMatches(pattern, value) {
  const regex = new RegExp(
    `^${pattern.split("*").map(escapeRegExp).join("[^/]*")}$`
  );
  return regex.test(value);
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
