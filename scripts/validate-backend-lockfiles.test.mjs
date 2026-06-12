import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { validateBackendLockfiles } from "./validate-backend-lockfiles.mjs";

test("accepts committed runtime and dev backend lockfiles", () => {
  const root = fixtureRoot({
    "pyproject.toml": pyprojectToml(),
    "requirements.lock": "fastapi==0.115.6\npydantic==2.10.4\nstarlette==0.41.3\n",
    "requirements-dev.lock":
      "fastapi==0.115.6\npydantic==2.10.4\nstarlette==0.41.3\npytest==8.3.4\niniconfig==2.0.0\n"
  });

  assert.deepEqual(validateBackendLockfiles({ root }), []);
});

test("rejects missing backend lockfiles", () => {
  const root = fixtureRoot({
    "pyproject.toml": pyprojectToml(),
    "requirements.lock": "fastapi==0.115.6\npydantic==2.10.4\nstarlette==0.41.3\n"
  });

  assert.deepEqual(validateBackendLockfiles({ root }), [
    "backend/requirements-dev.lock must be committed for reproducible pip installs."
  ]);
});

test("rejects missing backend project metadata", () => {
  const root = fixtureRoot({
    "requirements.lock": "fastapi==0.115.6\nstarlette==0.41.3\n",
    "requirements-dev.lock": "fastapi==0.115.6\nstarlette==0.41.3\npytest==8.3.4\n"
  });

  assert.deepEqual(validateBackendLockfiles({ root }), ["backend/pyproject.toml is required."]);
});

test("rejects empty or stale backend lockfiles", () => {
  const root = fixtureRoot({
    "pyproject.toml": pyprojectToml(),
    "requirements.lock": "",
    "requirements-dev.lock": "fastapi==0.115.6\npydantic==2.10.4\n"
  });

  assert.deepEqual(validateBackendLockfiles({ root }), [
    "backend/requirements.lock must contain pinned package constraints.",
    "backend/requirements.lock must pin fastapi.",
    "backend/requirements.lock must pin pydantic.",
    "backend/requirements-dev.lock must pin pytest."
  ]);
});

test("rejects direct-only backend constraints", () => {
  const root = fixtureRoot({
    "pyproject.toml": pyprojectToml(),
    "requirements.lock": "fastapi==0.115.6\npydantic==2.10.4\n",
    "requirements-dev.lock": "fastapi==0.115.6\npydantic==2.10.4\npytest==8.3.4\n"
  });

  assert.deepEqual(validateBackendLockfiles({ root }), [
    "backend/requirements.lock must include pinned transitive dependency constraints, not only declared direct dependencies.",
    "backend/requirements-dev.lock must include pinned transitive dependency constraints, not only declared direct dependencies."
  ]);
});

test("rejects dev constraints that omit runtime lock packages", () => {
  const root = fixtureRoot({
    "pyproject.toml": pyprojectToml(),
    "requirements.lock": "fastapi==0.115.6\npydantic==2.10.4\nstarlette==0.41.3\n",
    "requirements-dev.lock": "fastapi==0.115.6\npydantic==2.10.4\npytest==8.3.4\niniconfig==2.0.0\n"
  });

  assert.deepEqual(validateBackendLockfiles({ root }), [
    "backend/requirements-dev.lock must include every runtime constraint from requirements.lock: starlette."
  ]);
});

function fixtureRoot(files) {
  const root = mkdtempSync(join(tmpdir(), "places-backend-lockfiles-"));
  const backendDirectory = join(root, "backend");
  mkdirSync(backendDirectory);
  for (const [fileName, text] of Object.entries(files)) {
    writeFileSync(join(backendDirectory, fileName), text);
  }
  return root;
}

function pyprojectToml() {
  return `[project]
dependencies = [
  "fastapi>=0.115",
  "pydantic>=2.8"
]

[project.optional-dependencies]
dev = [
  "pytest>=8.3"
]
`;
}
