import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  parseGitignorePatterns,
  validateGitignoreText,
  validateIgnorePolicy
} from "./validate-ignore-policy.mjs";

test("accepts ignore policy that keeps generated artifacts out of source", () => {
  assert.deepEqual(validateGitignoreText(validGitignore()), []);
});

test("rejects missing generated artifact ignore patterns", () => {
  const text = validGitignore()
    .replace("__pycache__/\n", "")
    .replace("node_modules/\n", "")
    .replace("!.env.example\n", "");

  assert.deepEqual(validateGitignoreText(text), [
    ".gitignore must include __pycache__.",
    ".gitignore must include node_modules.",
    ".gitignore must include !.env.example."
  ]);
});

test("rejects ignored reproducibility lockfiles", () => {
  const text = `${validGitignore()}\n*.lock\npackage-lock.json\n`;

  assert.deepEqual(validateGitignoreText(text), [
    ".gitignore must not ignore required lockfile backend/requirements.lock.",
    ".gitignore must not ignore required lockfile backend/requirements-dev.lock.",
    ".gitignore must not ignore required lockfile mobile/package-lock.json.",
    ".gitignore must not ignore required lockfile admin/package-lock.json."
  ]);
});

test("allows explicit lockfile unignore rules after broad patterns", () => {
  const text = `${validGitignore()}\n*.lock\npackage-lock.json\n` +
    "!backend/requirements.lock\n" +
    "!backend/requirements-dev.lock\n" +
    "!mobile/package-lock.json\n" +
    "!admin/package-lock.json\n";

  assert.deepEqual(validateGitignoreText(text), []);
});

test("validates ignore policy from a root directory", () => {
  const root = mkdtempSync(join(tmpdir(), "places-ignore-policy-"));
  writeFileSync(join(root, ".gitignore"), validGitignore());

  assert.deepEqual(validateIgnorePolicy({ root }), []);
});

test("parses comments, negations, slashes, and backslashes", () => {
  assert.deepEqual(
    parseGitignorePatterns("# comment\n\n/node_modules/\n!.env.example\n.cache\\\n"),
    [
      { negated: false, normalized: "node_modules", pattern: "node_modules" },
      { negated: true, normalized: "!.env.example", pattern: ".env.example" },
      { negated: false, normalized: ".cache", pattern: ".cache" }
    ]
  );
});

function validGitignore() {
  return `.venv/
venv/
.tox/
.nox/
__pycache__/
.pytest_cache/
.ruff_cache/
.mypy_cache/
.coverage
htmlcov/
node_modules/
dist/
build/
.vite/
.turbo/
.cache/
.expo/
.expo-shared/
coverage/
.nyc_output/
pip-wheel-metadata/
.env
.env.*
!.env.example
*.log
*.sqlite
*.db
.DS_Store
Thumbs.db
`;
}
