import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  parseDockerignorePatterns,
  validateDockerContexts,
  validateDockerignoreText
} from "./validate-docker-contexts.mjs";

test("accepts hardened backend and admin dockerignore files", () => {
  const root = fixtureRoot({
    backend: validBackendDockerignore(),
    admin: validAdminDockerignore()
  });

  assert.deepEqual(validateDockerContexts({ root }), []);
});

test("rejects missing sensitive and noisy context patterns", () => {
  assert.deepEqual(
    validateDockerignoreText({
      contextName: "backend",
      text: ".venv\n.env\n.env.*\n!.env.example\n",
      requiredPatterns: ["__pycache__", "*.log", "*.sqlite", ".env", ".env.*", "!.env.example"]
    }),
    [
      "backend/.dockerignore must include __pycache__.",
      "backend/.dockerignore must include *.log.",
      "backend/.dockerignore must include *.sqlite."
    ]
  );
});

test("rejects broad env globs or explicit .env allow rules", () => {
  assert.deepEqual(
    validateDockerignoreText({
      contextName: "admin",
      text: ".env*\n!.env\n!.env.example\n",
      requiredPatterns: [".env", ".env.*", "!.env.example"]
    }),
    [
      "admin/.dockerignore must include .env.",
      "admin/.dockerignore must include .env.*.",
      "admin/.dockerignore must use .env.* instead of broad .env*.",
      "admin/.dockerignore must not allow .env files."
    ]
  );
});

test("normalizes comments, blank lines, slashes, and path separators", () => {
  assert.deepEqual(
    [...parseDockerignorePatterns("# comment\n\nnode_modules/\n.cache\\\n")].sort(),
    [".cache", "node_modules"]
  );
});

function fixtureRoot({ backend, admin }) {
  const root = mkdtempSync(join(tmpdir(), "places-docker-contexts-"));
  mkdirSync(join(root, "backend"), { recursive: true });
  mkdirSync(join(root, "admin"), { recursive: true });
  writeFileSync(join(root, "backend", ".dockerignore"), backend);
  writeFileSync(join(root, "admin", ".dockerignore"), admin);
  return root;
}

function validBackendDockerignore() {
  return `.venv
.tox
.nox
__pycache__
*.pyc
.pytest_cache
.ruff_cache
.mypy_cache
.hypothesis
.coverage
htmlcov
*.log
*.sqlite
*.db
pip-wheel-metadata
.env
.env.*
!.env.example
tests
`;
}

function validAdminDockerignore() {
  return `node_modules
dist
build
.vite
.turbo
.cache
coverage
*.log
*.sqlite
*.db
.env
.env.*
!.env.example
`;
}
