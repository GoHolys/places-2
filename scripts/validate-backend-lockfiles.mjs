#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REQUIRED_LOCKFILES = ["requirements.lock", "requirements-dev.lock"];

if (isMainModule(import.meta.url)) {
  const errors = validateBackendLockfiles({ root: process.cwd() });

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`lockfile_error: ${error}`);
    }
    process.exit(1);
  }

  console.log("backend_lockfiles_ok");
}

export function validateBackendLockfiles({ root }) {
  const backendDirectory = resolve(root, "backend");
  const pyprojectPath = resolve(backendDirectory, "pyproject.toml");
  const errors = [];
  if (!existsSync(pyprojectPath)) {
    return ["backend/pyproject.toml is required."];
  }
  const pyprojectText = readFileSync(pyprojectPath, "utf8");
  const runtimeDependencies = dependencyNamesFromPyprojectArray(
    pyprojectText,
    "dependencies",
  );
  const devDependencies = dependencyNamesFromPyprojectArray(pyprojectText, "dev");
  const pinnedPackagesByLockfile = new Map();
  for (const lockfileName of REQUIRED_LOCKFILES) {
    const lockfilePath = resolve(backendDirectory, lockfileName);
    if (!existsSync(lockfilePath)) {
      errors.push(`backend/${lockfileName} must be committed for reproducible pip installs.`);
      continue;
    }
    const lockfileText = readFileSync(lockfilePath, "utf8");
    const requiredPackages =
      lockfileName === "requirements-dev.lock"
        ? [...runtimeDependencies, ...devDependencies]
        : runtimeDependencies;
    pinnedPackagesByLockfile.set(lockfileName, pinnedPackageNames(lockfileText));
    errors.push(
      ...validateBackendLockfileText({
        lockfileName,
        text: lockfileText,
        requiredPackages
      }),
    );
  }
  const runtimePinnedPackages = pinnedPackagesByLockfile.get("requirements.lock");
  const devPinnedPackages = pinnedPackagesByLockfile.get("requirements-dev.lock");
  if (runtimePinnedPackages && devPinnedPackages) {
    const missingFromDevLock = [...runtimePinnedPackages]
      .filter((packageName) => !devPinnedPackages.has(packageName))
      .sort((left, right) => left.localeCompare(right));
    if (missingFromDevLock.length > 0) {
      errors.push(
        `backend/requirements-dev.lock must include every runtime constraint from requirements.lock: ${missingFromDevLock.join(", ")}.`
      );
    }
  }
  return errors;
}

export function validateBackendLockfileText({ lockfileName, text, requiredPackages }) {
  const errors = [];
  const pinnedPackages = pinnedPackageNames(text);
  if (pinnedPackages.size === 0) {
    errors.push(`backend/${lockfileName} must contain pinned package constraints.`);
  }
  const missingRequiredPackages = [];
  for (const packageName of requiredPackages) {
    if (!pinnedPackages.has(packageName)) {
      missingRequiredPackages.push(packageName);
    }
  }
  for (const packageName of missingRequiredPackages) {
    errors.push(`backend/${lockfileName} must pin ${packageName}.`);
  }
  if (
    pinnedPackages.size > 0 &&
    missingRequiredPackages.length === 0 &&
    pinnedPackages.size <= requiredPackages.length
  ) {
    errors.push(
      `backend/${lockfileName} must include pinned transitive dependency constraints, not only declared direct dependencies.`
    );
  }
  return errors;
}

function dependencyNamesFromPyprojectArray(text, arrayName) {
  const match = new RegExp(`${arrayName}\\s*=\\s*\\[([\\s\\S]*?)\\]`, "m").exec(text);
  if (!match) {
    return [];
  }
  return Array.from(match[1].matchAll(/["']([^"']+)["']/g))
    .map((item) => dependencyName(item[1]))
    .filter((name) => name !== null);
}

function dependencyName(specifier) {
  const match = /^([A-Za-z0-9_.-]+)/.exec(specifier.trim());
  return match ? normalizePackageName(match[1]) : null;
}

function pinnedPackageNames(text) {
  const packageNames = new Set();
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#") || line.startsWith("--")) {
      continue;
    }
    const normalizedLine = line.replace(/\\$/, "").trim();
    const match = /^([A-Za-z0-9_.-]+)(?:\[[^\]]+\])?\s*(?:==|===)\s*[^;\s]+/.exec(
      normalizedLine,
    );
    if (match) {
      packageNames.add(normalizePackageName(match[1]));
    }
  }
  return packageNames;
}

function normalizePackageName(name) {
  return name.toLowerCase().replace(/[_.]+/g, "-");
}

function isMainModule(moduleUrl) {
  return process.argv[1] ? fileURLToPath(moduleUrl) === resolve(process.argv[1]) : false;
}
