import { strict as assert } from "node:assert";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { parseCliArgs, releaseGateCommands, runReleaseGates } from "./run-release-gates.mjs";

test("lists validate scripts in deterministic order", () => {
  const root = mkdtempSync(join(tmpdir(), "places-release-gates-"));
  try {
    mkdirSync(join(root, "scripts"));
    writeFileSync(join(root, "scripts", "validate-zulu.mjs"), "");
    writeFileSync(join(root, "scripts", "validate-alpha.mjs"), "");
    writeFileSync(join(root, "scripts", "validate-alpha.test.mjs"), "");
    writeFileSync(join(root, "scripts", "run-release-gates.mjs"), "");

    assert.deepEqual(
      releaseGateCommands({ root }).map((command) => command.label),
      ["node scripts/validate-alpha.mjs", "node scripts/validate-zulu.mjs"],
    );
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});

test("stops at first failed gate", () => {
  const root = mkdtempSync(join(tmpdir(), "places-release-gates-"));
  try {
    mkdirSync(join(root, "scripts"));
    writeFileSync(join(root, "scripts", "validate-alpha.mjs"), "");
    writeFileSync(join(root, "scripts", "validate-zulu.mjs"), "");
    const calls = [];
    const result = runReleaseGates({
      root,
      stdout: sink(),
      stderr: sink(),
      spawn: (executable, args) => {
        calls.push([executable, args]);
        return { status: calls.length === 1 ? 0 : 9 };
      }
    });

    assert.equal(result.exitCode, 9);
    assert.equal(result.passed, 1);
    assert.equal(result.failedCommand, "node scripts/validate-zulu.mjs");
    assert.equal(calls.length, 2);
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});

test("supports focused command labels for targeted reruns", () => {
  const root = mkdtempSync(join(tmpdir(), "places-release-gates-"));
  try {
    mkdirSync(join(root, "scripts"));
    writeFileSync(join(root, "scripts", "validate-alpha.mjs"), "");
    writeFileSync(join(root, "scripts", "validate-zulu.mjs"), "");
    const calls = [];
    const result = runReleaseGates({
      root,
      stdout: sink(),
      stderr: sink(),
      only: ["node scripts/validate-zulu.mjs"],
      spawn: (executable, args) => {
        calls.push([executable, args]);
        return { status: 0 };
      }
    });

    assert.equal(result.exitCode, 0);
    assert.equal(result.passed, 1);
    assert.equal(calls.length, 1);
    assert.match(calls[0][1][0], /validate-zulu\.mjs$/);
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});

test("supports focused script-name aliases for targeted reruns", () => {
  const root = mkdtempSync(join(tmpdir(), "places-release-gates-"));
  try {
    mkdirSync(join(root, "scripts"));
    writeFileSync(join(root, "scripts", "validate-alpha.mjs"), "");
    writeFileSync(join(root, "scripts", "validate-zulu.mjs"), "");
    const calls = [];
    const result = runReleaseGates({
      root,
      stdout: sink(),
      stderr: sink(),
      only: ["validate-zulu", "scripts/validate-missing.mjs"],
      spawn: (executable, args) => {
        calls.push([executable, args]);
        return { status: 0 };
      }
    });

    assert.equal(result.exitCode, 0);
    assert.equal(result.passed, 1);
    assert.equal(calls.length, 1);
    assert.match(calls[0][1][0], /validate-zulu\.mjs$/);
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});

test("skips lockfile validators only when explicitly requested", () => {
  const root = mkdtempSync(join(tmpdir(), "places-release-gates-"));
  try {
    mkdirSync(join(root, "scripts"));
    writeFileSync(join(root, "scripts", "validate-alpha.mjs"), "");
    writeFileSync(join(root, "scripts", "validate-backend-lockfiles.mjs"), "");
    writeFileSync(join(root, "scripts", "validate-frontend-lockfiles.mjs"), "");
    const calls = [];
    const result = runReleaseGates({
      root,
      stdout: sink(),
      stderr: sink(),
      skipLockfiles: true,
      spawn: (executable, args) => {
        calls.push([executable, args]);
        return { status: 0 };
      }
    });

    assert.equal(result.exitCode, 0);
    assert.equal(result.passed, 1);
    assert.equal(calls.length, 1);
    assert.match(calls[0][1][0], /validate-alpha\.mjs$/);
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});

test("parses list, help, and comma-separated only options", () => {
  assert.deepEqual(parseCliArgs(["--list"]), {
    errors: [],
    help: false,
    list: true,
    only: [],
    skipLockfiles: false
  });
  assert.deepEqual(parseCliArgs(["--help"]), {
    errors: [],
    help: true,
    list: false,
    only: [],
    skipLockfiles: false
  });
  assert.deepEqual(parseCliArgs(["--only", "validate-readme, validate-deployment-docs"]), {
    errors: [],
    help: false,
    list: false,
    only: ["validate-readme", "validate-deployment-docs"],
    skipLockfiles: false
  });
  assert.deepEqual(parseCliArgs(["--skip-lockfiles"]), {
    errors: [],
    help: false,
    list: false,
    only: [],
    skipLockfiles: true
  });
});

test("rejects unsupported or incomplete CLI options", () => {
  assert.deepEqual(parseCliArgs(["--only", "--list"]).errors, [
    "--only requires a gate label or script name."
  ]);
  assert.equal(parseCliArgs(["--only", "--list"]).list, true);
  assert.deepEqual(parseCliArgs(["--unknown"]).errors, ["unsupported argument --unknown"]);
});

function sink() {
  return { write() {} };
}
