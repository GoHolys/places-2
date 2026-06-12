import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import { validateCodeqlWorkflow, validateCodeqlWorkflowText } from "./validate-codeql-workflow.mjs";

test("accepts a hardened CodeQL workflow", () => {
  assert.deepEqual(validateCodeqlWorkflowText(validWorkflow()), []);
});

test("rejects missing triggers and permissions", () => {
  const workflow = validWorkflow()
    .replace("  pull_request:\n", "")
    .replace("  schedule:\n    - cron: \"32 4 * * 1\"\n", "")
    .replace("  security-events: write\n", "");

  assert.deepEqual(validateCodeqlWorkflowText(workflow), [
    "codeql workflow must run on pull_request.",
    "codeql workflow must run on a weekly schedule.",
    "codeql workflow must grant security-events: write."
  ]);
});

test("rejects missing matrix coverage and action pins", () => {
  const workflow = validWorkflow()
    .replace("          - language: python\n            build-mode: none\n", "")
    .replace("github/codeql-action/init@v3", "github/codeql-action/init@v2")
    .replace("github/codeql-action/analyze@v3", "github/codeql-action/analyze@v2");

  assert.deepEqual(validateCodeqlWorkflowText(workflow), [
    "codeql analyze matrix must include Python with build-mode: none.",
    "codeql analyze job must use github/codeql-action/init@v3.",
    "codeql analyze job must use github/codeql-action/analyze@v3."
  ]);
});

test("rejects missing matrix build mode wiring", () => {
  const workflow = validWorkflow().replace("          build-mode: ${{ matrix.build-mode }}\n", "");

  assert.deepEqual(validateCodeqlWorkflowText(workflow), [
    "codeql init step must use matrix.build-mode."
  ]);
});

test("validates codeql.yml from a root directory", () => {
  const root = mkdtempSync(join(tmpdir(), "places-codeql-"));
  mkdirSync(join(root, ".github", "workflows"), { recursive: true });
  writeFileSync(join(root, ".github", "workflows", "codeql.yml"), validWorkflow());

  assert.deepEqual(validateCodeqlWorkflow({ root }), []);
});

function validWorkflow() {
  return `name: codeql

on:
  pull_request:
  push:
    branches: [main]
  schedule:
    - cron: "32 4 * * 1"

permissions:
  contents: read
  security-events: write

jobs:
  analyze:
    name: Analyze (\${{ matrix.language }})
    runs-on: ubuntu-latest
    timeout-minutes: 30
    strategy:
      fail-fast: false
      matrix:
        include:
          - language: python
            build-mode: none
          - language: javascript-typescript
            build-mode: none
    steps:
      - uses: actions/checkout@v4
      - uses: github/codeql-action/init@v3
        with:
          languages: \${{ matrix.language }}
          build-mode: \${{ matrix.build-mode }}
      - uses: github/codeql-action/analyze@v3
        with:
          category: "/language:\${{ matrix.language }}"
`;
}
