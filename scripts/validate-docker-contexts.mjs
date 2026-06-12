#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REQUIRED_CONTEXTS = {
  backend: [
    ".venv",
    "__pycache__",
    "*.pyc",
    ".pytest_cache",
    ".ruff_cache",
    ".mypy_cache",
    ".coverage",
    "htmlcov",
    "*.log",
    "*.sqlite",
    "*.db",
    ".env",
    ".env.*",
    "!.env.example",
    "tests"
  ],
  admin: [
    "node_modules",
    "dist",
    "build",
    ".vite",
    ".turbo",
    ".cache",
    "coverage",
    "*.log",
    "*.sqlite",
    "*.db",
    ".env",
    ".env.*",
    "!.env.example"
  ]
};

if (isMainModule(import.meta.url)) {
  const errors = validateDockerContexts({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`docker_context_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("docker_contexts_ok");
}

export function validateDockerContexts({ root }) {
  const errors = [];
  for (const [contextName, requiredPatterns] of Object.entries(REQUIRED_CONTEXTS)) {
    const dockerignorePath = resolve(root, contextName, ".dockerignore");
    if (!existsSync(dockerignorePath)) {
      errors.push(`${contextName}/.dockerignore is required.`);
      continue;
    }
    errors.push(
      ...validateDockerignoreText({
        contextName,
        text: readFileSync(dockerignorePath, "utf8"),
        requiredPatterns
      })
    );
  }
  return errors;
}

export function validateDockerignoreText({ contextName, text, requiredPatterns }) {
  const patterns = parseDockerignorePatterns(text);
  const errors = [];

  for (const requiredPattern of requiredPatterns) {
    if (!patterns.has(normalizeDockerignorePattern(requiredPattern))) {
      errors.push(`${contextName}/.dockerignore must include ${requiredPattern}.`);
    }
  }

  if (patterns.has(normalizeDockerignorePattern(".env*"))) {
    errors.push(`${contextName}/.dockerignore must use .env.* instead of broad .env*.`);
  }
  if (patterns.has(normalizeDockerignorePattern("!.env"))) {
    errors.push(`${contextName}/.dockerignore must not allow .env files.`);
  }

  return errors;
}

export function parseDockerignorePatterns(text) {
  const patterns = new Set();
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }
    patterns.add(normalizeDockerignorePattern(line));
  }
  return patterns;
}

function normalizeDockerignorePattern(pattern) {
  return pattern.replace(/\\/g, "/").replace(/\/+$/, "");
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
