#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

if (isMainModule(import.meta.url)) {
  const options = parseCliArgs(process.argv.slice(2));
  if (options.help) {
    process.stdout.write(helpText());
    process.exitCode = 0;
  } else if (options.errors.length > 0) {
    for (const error of options.errors) {
      process.stderr.write(`release_gates_error: ${error}\n`);
    }
    process.stderr.write(helpText());
    process.exitCode = 2;
  } else if (options.list) {
    for (const command of releaseGateCommands({ root: process.cwd() })) {
      process.stdout.write(`${command.label}\n`);
    }
    process.exitCode = 0;
  } else {
    const result = runReleaseGates({
      root: process.cwd(),
      stdout: process.stdout,
      stderr: process.stderr,
      only: options.only,
      skipLockfiles: options.skipLockfiles
    });
    process.exitCode = result.exitCode;
  }
}

export function runReleaseGates({
  root,
  stdout = process.stdout,
  stderr = process.stderr,
  spawn = spawnSync,
  only = [],
  skipLockfiles = false
}) {
  const commands = releaseGateCommands({ root })
    .filter((command) => commandMatchesOnly(command, only))
    .filter((command) => !skipLockfiles || !isLockfileGate(command));
  if (commands.length === 0) {
    stderr.write("release_gates_error: no release gate commands found\n");
    return { exitCode: 1, passed: 0, failedCommand: null };
  }

  let passed = 0;
  for (const command of commands) {
    stdout.write(`release_gate_start ${command.label}\n`);
    const result = spawn(command.executable, command.args, {
      cwd: root,
      stdio: "inherit",
      shell: false
    });
    if (result.error) {
      stderr.write(
        `release_gates_error: ${command.label} could not start: ${result.error.message}\n`,
      );
      return { exitCode: 1, passed, failedCommand: command.label };
    }
    if (typeof result.status !== "number" || result.status !== 0) {
      const status = typeof result.status === "number" ? result.status : "unknown";
      stderr.write(`release_gates_error: ${command.label} failed with status ${status}\n`);
      return {
        exitCode: typeof result.status === "number" ? result.status : 1,
        passed,
        failedCommand: command.label
      };
    }
    passed += 1;
    stdout.write(`release_gate_ok ${command.label}\n`);
  }

  stdout.write(`release_gates_ok count=${passed}\n`);
  return { exitCode: 0, passed, failedCommand: null };
}

export function releaseGateCommands({ root }) {
  const scriptsDirectory = resolve(root, "scripts");
  if (!existsSync(scriptsDirectory)) {
    return [];
  }
  return readdirSync(scriptsDirectory, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .filter((name) => /^validate-.+\.mjs$/.test(name) && !name.endsWith(".test.mjs"))
    .sort((left, right) => left.localeCompare(right))
    .map((name) => ({
      name,
      label: `node scripts/${name}`,
      executable: process.execPath,
      args: [resolve(scriptsDirectory, name)]
    }));
}

export function parseCliArgs(args) {
  const options = {
    errors: [],
    help: false,
    list: false,
    only: [],
    skipLockfiles: false
  };

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--help" || arg === "-h") {
      options.help = true;
      continue;
    }
    if (arg === "--list") {
      options.list = true;
      continue;
    }
    if (arg === "--skip-lockfiles") {
      options.skipLockfiles = true;
      continue;
    }
    if (arg === "--only") {
      const value = args[index + 1];
      if (!value || value.startsWith("--")) {
        options.errors.push("--only requires a gate label or script name.");
      } else {
        options.only.push(...splitOnlyValues(value));
        index += 1;
      }
      continue;
    }
    if (arg.startsWith("--only=")) {
      const value = arg.slice("--only=".length);
      if (!value) {
        options.errors.push("--only requires a gate label or script name.");
      } else {
        options.only.push(...splitOnlyValues(value));
      }
      continue;
    }
    options.errors.push(`unsupported argument ${arg}`);
  }

  return options;
}

function commandMatchesOnly(command, only) {
  if (only.length === 0) {
    return true;
  }
  return only.some((value) => {
    const normalized = value.trim();
    return (
      normalized === command.label ||
      normalized === command.name ||
      normalized === `scripts/${command.name}` ||
      normalized === command.name.replace(/\.mjs$/, "")
    );
  });
}

function isLockfileGate(command) {
  return (
    command.name === "validate-backend-lockfiles.mjs" ||
    command.name === "validate-frontend-lockfiles.mjs"
  );
}

function splitOnlyValues(value) {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function helpText() {
  return `Run dependency-free release validators.

Usage:
  node scripts/run-release-gates.mjs
  node scripts/run-release-gates.mjs --list
  node scripts/run-release-gates.mjs --skip-lockfiles
  node scripts/run-release-gates.mjs --only validate-readme.mjs
  node scripts/run-release-gates.mjs --only validate-readme,validate-deployment-docs

Options:
  --list              Print discovered gate commands without running them.
  --skip-lockfiles    Run dependency-free gates except backend/frontend
                      lockfile validators. Production release runs should not
                      use this option.
  --only <gate>       Run one or more comma-separated gates by command label,
                      script name, script path, or script basename.
  -h, --help          Show this help.
`;
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
