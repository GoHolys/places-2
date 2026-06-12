import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

import { validateSourceArtifacts } from "./validate-source-artifacts.mjs";

test("accepts a clean source tree", () => {
  const root = fixtureRoot({
    "backend/app/main.py": "def create_app():\n    return None\n",
    "mobile/src/app/index.tsx": "export default function Route() { return null; }\n",
    "admin/src/main.tsx": "export function bootstrap() { return null; }\n"
  });

  assert.deepEqual(validateSourceArtifacts({ root }), []);
});

test("rejects Python bytecode and generated cache directories", () => {
  const root = fixtureRoot({
    "backend/app/__pycache__/main.cpython-312.pyc": "bytecode",
    "backend/.pytest_cache/v/cache/nodeids": "[]",
    "backend/.ruff_cache/0.6.0/123": "{}",
    "backend/.mypy_cache/3.12/app/main.meta.json": "{}"
  });

  assert.deepEqual(validateSourceArtifacts({ root }), [
    "backend/.mypy_cache/ is a generated artifact directory and must not be kept in source.",
    "backend/.pytest_cache/ is a generated artifact directory and must not be kept in source.",
    "backend/.ruff_cache/ is a generated artifact directory and must not be kept in source.",
    "backend/app/__pycache__/ is a generated artifact directory and must not be kept in source."
  ]);
});

test("rejects common local metadata artifacts", () => {
  const root = fixtureRoot({
    ".coverage": "coverage data",
    ".DS_Store": "metadata",
    "Thumbs.db": "metadata",
    "backend/app/module.pyo": "optimized bytecode"
  });

  assert.deepEqual(validateSourceArtifacts({ root }), [
    ".DS_Store is a generated artifact and must not be kept in source.",
    ".coverage is a generated artifact and must not be kept in source.",
    "Thumbs.db is a generated artifact and must not be kept in source.",
    "backend/app/module.pyo is a generated artifact and must not be kept in source."
  ]);
});

test("rejects dependency folders and build outputs", () => {
  const root = fixtureRoot({
    "mobile/node_modules/react/package.json": "{}",
    "mobile/.expo/settings.json": "{}",
    "mobile/.expo-shared/assets.json": "{}",
    "mobile/dist/index.html": "<!doctype html>",
    "admin/build/assets/app.js": "",
    "admin/coverage/lcov.info": "",
    "backend/.venv/pyvenv.cfg": "",
    "backend/htmlcov/index.html": ""
  });

  assert.deepEqual(validateSourceArtifacts({ root }), [
    "admin/build/ is a generated artifact directory and must not be kept in source.",
    "admin/coverage/ is a generated artifact directory and must not be kept in source.",
    "backend/.venv/ is a generated artifact directory and must not be kept in source.",
    "backend/htmlcov/ is a generated artifact directory and must not be kept in source.",
    "mobile/.expo-shared/ is a generated artifact directory and must not be kept in source.",
    "mobile/.expo/ is a generated artifact directory and must not be kept in source.",
    "mobile/dist/ is a generated artifact directory and must not be kept in source.",
    "mobile/node_modules/ is a generated artifact directory and must not be kept in source."
  ]);
});

test("skips VCS internals", () => {
  const root = fixtureRoot({
    ".git/objects/__pycache__/ignored.pyc": "not source",
    "backend/app/main.py": "def create_app():\n    return None\n"
  });

  assert.deepEqual(validateSourceArtifacts({ root }), []);
});

function fixtureRoot(files) {
  const root = mkdtempSync(join(tmpdir(), "places-source-artifacts-"));
  for (const [relativePath, text] of Object.entries(files)) {
    const absolutePath = join(root, relativePath);
    mkdirSync(dirname(absolutePath), { recursive: true });
    writeFileSync(absolutePath, text);
  }
  return root;
}
