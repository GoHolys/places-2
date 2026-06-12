import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

import {
  validateBackendPyproject,
  validateFrontendPackageJson,
  validateRuntimeManifests
} from "./validate-runtime-manifests.mjs";

test("accepts pinned runtime manifests", () => {
  const root = fixtureRoot({
    "backend/pyproject.toml": validPyproject(),
    "mobile/package.json": validPackageJson("mobile"),
    "admin/package.json": validPackageJson("admin")
  });

  assert.deepEqual(validateRuntimeManifests({ root }), []);
});

test("rejects backend runtime metadata drift", () => {
  assert.deepEqual(validateBackendPyproject("[project]\nrequires-python = \">=3.11\"\n"), [
    'backend/pyproject.toml must set requires-python = ">=3.12".',
    'backend/pyproject.toml must set Ruff target-version = "py312".',
    'backend/pyproject.toml must set mypy python_version = "3.12".',
    "backend/pyproject.toml dev dependencies must include mypy.",
    "backend/pyproject.toml dev dependencies must include pytest.",
    "backend/pyproject.toml dev dependencies must include ruff."
  ]);
});

test("rejects frontend packages without Node and npm engines", () => {
  const packageJson = JSON.parse(validPackageJson("admin"));
  packageJson.engines = { node: ">=20", npm: ">=9" };

  assert.deepEqual(
    validateFrontendPackageJson({
      appName: "admin",
      text: JSON.stringify(packageJson)
    }),
    [
      'admin/package.json must set engines.node to ">=22 <23".',
      'admin/package.json must set engines.npm to ">=10".'
    ]
  );
});

test("rejects public frontend packages", () => {
  const packageJson = JSON.parse(validPackageJson("mobile"));
  packageJson.private = false;

  assert.deepEqual(
    validateFrontendPackageJson({
      appName: "mobile",
      text: JSON.stringify(packageJson)
    }),
    ["mobile/package.json must keep private: true."]
  );
});

test("rejects frontend packages with drifted quality scripts", () => {
  const packageJson = JSON.parse(validPackageJson("admin"));
  packageJson.scripts = {
    build: "vite build",
    lint: "eslint src",
    "format:check": "prettier .",
    typecheck: "tsc",
    test: "vitest"
  };

  assert.deepEqual(
    validateFrontendPackageJson({
      appName: "admin",
      text: JSON.stringify(packageJson)
    }),
    [
      'admin/package.json scripts.format:check must be "prettier --check .".',
      'admin/package.json scripts.lint must be "eslint .".',
      'admin/package.json scripts.typecheck must be "tsc --noEmit".',
      'admin/package.json scripts.build must be "tsc --noEmit && vite build".',
      'admin/package.json scripts.test must be "vitest run".'
    ]
  );
});

function fixtureRoot(files) {
  const root = mkdtempSync(join(tmpdir(), "places-runtime-manifests-"));
  for (const [relativePath, text] of Object.entries(files)) {
    const absolutePath = join(root, relativePath);
    mkdirSync(dirname(absolutePath), { recursive: true });
    writeFileSync(absolutePath, text);
  }
  return root;
}

function validPyproject() {
  return `[project]
requires-python = ">=3.12"

[tool.ruff]
target-version = "py312"

[tool.mypy]
python_version = "3.12"

[project.optional-dependencies]
dev = [
  "mypy>=1.11",
  "pytest>=8.3",
  "ruff>=0.6"
]
`;
}

function validPackageJson(name) {
  return JSON.stringify(
    {
      name,
      private: true,
      engines: {
        node: ">=22 <23",
        npm: ">=10"
      },
      scripts: {
        "format:check": "prettier --check .",
        lint: "eslint .",
        typecheck: "tsc --noEmit",
        build:
          name === "admin" ? "tsc --noEmit && vite build" : "expo export --platform web",
        test: name === "admin" ? "vitest run" : "jest --runInBand"
      }
    },
    null,
    2
  );
}
